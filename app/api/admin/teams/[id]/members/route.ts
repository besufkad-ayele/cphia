import { chunks, readAll } from '@/app/lib/supabase/read-all';
import { trainingGate, trainingReason } from '@/app/lib/courses/deployment';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { isTeamMemberRole } from '@/app/lib/admin/ops';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

function assignmentRoleOf(value: unknown): 'primary' | 'backup' {
  return value === 'backup' ? 'backup' : 'primary';
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.members');
  if (!gate.ok) return gate.error;
  const { id: teamId } = await params;
  const body = await request.json().catch(() => ({}));
  const registrationIds: string[] = Array.isArray(body.registrationIds)
    ? body.registrationIds.map((value: unknown) => String(value)).filter(Boolean).slice(0, 200)
    : body.registrationId
      ? [String(body.registrationId)]
      : [];
  const roleRaw = String(body.role ?? 'member');
  const role = isTeamMemberRole(roleRaw) ? roleRaw : 'member';
  const assignmentRole = assignmentRoleOf(body.assignmentRole);

  if (!registrationIds.length) {
    return NextResponse.json({ error: 'INVALID', message: 'Pick at least one volunteer.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: team, error: teamError } = await supabase
      .from('ops_teams')
      .select('id, name, cohort_id, status, required_count, backup_count')
      .eq('id', teamId)
      .maybeSingle();
    if (teamError) return dbError(teamError);
    if (!team) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const { data: approved, error: approvedError } = await supabase
      .from('registrations')
      .select('id')
      .in('id', registrationIds)
      .eq('review_status', 'approved');
    if (approvedError) return dbError(approvedError);
    const allowed = new Set((approved ?? []).map((row) => row.id as string));
    const candidateIds = registrationIds.filter((id) => allowed.has(id));

    if (!candidateIds.length) {
      return NextResponse.json({ error: 'NOT_APPROVED', message: 'Only approved volunteers can join a team.' }, { status: 400 });
    }

    // Exclusive: one active team membership per cohort.
    const { data: peers, error: peersError } = await supabase
      .from('ops_teams')
      .select('id, name')
      .eq('cohort_id', team.cohort_id)
      .eq('status', 'active')
      .neq('id', teamId);
    if (peersError) return dbError(peersError);
    // Only the volunteers being added matter. Embedding every peer team's members was cut
    // at 1,000 rows, so the one-team-per-event check could miss someone.
    const peerName = new Map((peers ?? []).map((p) => [p.id as string, p.name as string]));
    const taken = { data: [] as Array<{ team_id: string; registration_id: string }> };
    for (const group of peerName.size ? chunks(candidateIds) : []) {
      const page = await readAll<{ team_id: string; registration_id: string }>((from, to) =>
        supabase
          .from('ops_team_members')
          .select('id, team_id, registration_id')
          .in('team_id', [...peerName.keys()])
          .in('registration_id', group)
          .order('id', { ascending: true })
          .range(from, to));
      if (page.error) return dbError(page.error as never);
      taken.data.push(...page.data);
    }

    const elsewhere = new Map<string, string>();
    for (const member of taken.data)
      if (member.registration_id) elsewhere.set(member.registration_id, peerName.get(member.team_id) || 'another space');

    const blocked = candidateIds.filter((id) => elsewhere.has(id));
    if (blocked.length) {
      const sample = elsewhere.get(blocked[0]);
      return NextResponse.json(
        {
          error: 'ALREADY_ASSIGNED',
          message: `A volunteer is already assigned to another space in this event${sample ? ` (“${sample}”)` : ''}. Remove them there first.`,
          registrationIds: blocked,
        },
        { status: 409 },
      );
    }

    const { data: existingMembers, error: existingError } = await supabase
      .from('ops_team_members')
      .select('registration_id, assignment_role')
      .eq('team_id', teamId);
    if (existingError) return dbError(existingError);

    const existingIds = new Set((existingMembers ?? []).map((row) => row.registration_id as string));
    const newIds = candidateIds.filter((id) => !existingIds.has(id));

    const required = Number(team.required_count ?? 0);
    const backupCap = Number(team.backup_count ?? 0);
    let primaryCount = (existingMembers ?? []).filter((row) => (row.assignment_role || 'primary') === 'primary').length;
    let backupCount = (existingMembers ?? []).filter((row) => row.assignment_role === 'backup').length;

    if (assignmentRole === 'primary' && required > 0 && primaryCount + newIds.length > required) {
      return NextResponse.json(
        {
          error: 'QUOTA_PRIMARY',
          message: `This space only allows ${required} primary volunteers (currently ${primaryCount}).`,
        },
        { status: 409 },
      );
    }
    if (assignmentRole === 'backup' && backupCap > 0 && backupCount + newIds.length > backupCap) {
      return NextResponse.json(
        {
          error: 'QUOTA_BACKUP',
          message: `This space only allows ${backupCap} backup volunteers (currently ${backupCount}).`,
        },
        { status: 409 },
      );
    }

    const warning = await trainingGate(teamId, candidateIds, body.confirmTraining === true && !!trainingReason(body));
    if (warning) return warning;
    const rows = candidateIds.map((registrationId) => ({
      team_id: teamId,
      registration_id: registrationId,
      role,
      assignment_role: assignmentRole,
    }));

    const { error } = await supabase.from('ops_team_members').upsert(rows, {
      onConflict: 'team_id,registration_id',
      ignoreDuplicates: false,
    });
    if (error) return dbError(error);

    await logActivity({
      actor: gate.session,
      action: 'team.members.add',
      summary: `${gate.session.fullName} added ${rows.length} volunteer(s) to “${team.name}” as ${assignmentRole}`,
      entityType: 'team',
      entityId: teamId,
      metadata: { trainingReason: body.confirmTraining === true ? trainingReason(body) : undefined, count: rows.length, role, assignmentRole, trainingWarningAccepted: body.confirmTraining === true },
      request,
    });
    return NextResponse.json({ ok: true, added: rows.length, assignmentRole });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.members');
  if (!gate.ok) return gate.error;
  const { id: teamId } = await params;
  const body = await request.json().catch(() => ({}));
  const memberId = String(body.memberId ?? '');
  const assignmentRole = assignmentRoleOf(body.assignmentRole);
  if (!memberId) {
    return NextResponse.json({ error: 'INVALID', message: 'memberId is required.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: team, error: teamError } = await supabase
      .from('ops_teams')
      .select('id, required_count, backup_count')
      .eq('id', teamId)
      .maybeSingle();
    if (teamError) return dbError(teamError);
    if (!team) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const { data: members, error: membersError } = await supabase
      .from('ops_team_members')
      .select('id, registration_id, assignment_role')
      .eq('team_id', teamId);
    if (membersError) return dbError(membersError);

    const target = (members ?? []).find((row) => row.id === memberId);
    if (!target) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const required = Number(team.required_count ?? 0);
    const backupCap = Number(team.backup_count ?? 0);
    const primaryCount = (members ?? []).filter(
      (row) => row.id !== memberId && (row.assignment_role || 'primary') === 'primary',
    ).length;
    const backupCount = (members ?? []).filter(
      (row) => row.id !== memberId && row.assignment_role === 'backup',
    ).length;

    if (assignmentRole === 'primary' && required > 0 && primaryCount + 1 > required) {
      return NextResponse.json(
        { error: 'QUOTA_PRIMARY', message: `Primary quota is ${required}.` },
        { status: 409 },
      );
    }
    if (assignmentRole === 'backup' && backupCap > 0 && backupCount + 1 > backupCap) {
      return NextResponse.json(
        { error: 'QUOTA_BACKUP', message: `Backup quota is ${backupCap}.` },
        { status: 409 },
      );
    }

    if (assignmentRole === 'primary' && target.assignment_role === 'backup') {
      const warning = await trainingGate(teamId, [target.registration_id], body.confirmTraining === true && !!trainingReason(body));
      if (warning) return warning;
    }
    const { error } = await supabase
      .from('ops_team_members')
      .update({ assignment_role: assignmentRole })
      .eq('id', memberId)
      .eq('team_id', teamId);
    if (error) return dbError(error);

    if(body.confirmTraining===true) await logActivity({actor:gate.session,action:'team.members.promote',summary:'Training warning accepted during promotion',entityType:'team',entityId:teamId,metadata:{memberId,trainingReason:trainingReason(body)},request});
    return NextResponse.json({ ok: true, assignmentRole });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.members');
  if (!gate.ok) return gate.error;
  const { id: teamId } = await params;
  const memberId = request.nextUrl.searchParams.get('memberId') || '';
  if (!memberId) return NextResponse.json({ error: 'INVALID' }, { status: 400 });

  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('ops_team_members').delete().eq('id', memberId).eq('team_id', teamId);
    if (error) return dbError(error);
    await logActivity({
      actor: gate.session,
      action: 'team.members.remove',
      summary: `${gate.session.fullName} removed a volunteer from a floor team`,
      entityType: 'team',
      entityId: teamId,
      metadata: { memberId },
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
