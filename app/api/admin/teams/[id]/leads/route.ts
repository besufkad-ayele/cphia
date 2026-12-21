import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { isTeamLeadRole, type TeamLeadRole } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

async function leadershipConflict(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  teamId: string,
  adminId: string,
) {
  const { data: team, error } = await supabase
    .from('ops_teams')
    .select('supervisor_admin_id, co_supervisor_admin_id')
    .eq('id', teamId)
    .maybeSingle();
  if (error) throw error;
  if (!team) return 'Team not found.';
  if (team.supervisor_admin_id === adminId || team.co_supervisor_admin_id === adminId) {
    return 'That account is already a supervisor on this space. No dual roles.';
  }
  return null;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  const { id: teamId } = await params;
  const body = await request.json().catch(() => ({}));
  const adminId = String(body.adminId ?? '').trim();
  const roleRaw = String(body.role ?? '');
  if (!adminId || !isTeamLeadRole(roleRaw)) {
    return NextResponse.json(
      { error: 'INVALID', message: 'Pick an admin and a zone captain or co-zone captain role.' },
      { status: 400 },
    );
  }
  const role = roleRaw as TeamLeadRole;

  try {
    const supabase = getSupabaseAdmin();
    const { data: team, error: teamError } = await supabase
      .from('ops_teams')
      .select('id, name')
      .eq('id', teamId)
      .maybeSingle();
    if (teamError) return dbError(teamError);
    if (!team) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const conflict = await leadershipConflict(supabase, teamId, adminId);
    if (conflict) {
      return NextResponse.json({ error: 'DUAL_ROLE', message: conflict }, { status: 400 });
    }

    const { data: admin, error: adminError } = await supabase
      .from('admins')
      .select('id, full_name, email, status, role_key, role')
      .eq('id', adminId)
      .eq('status', 'active')
      .maybeSingle();
    if (adminError) return dbError(adminError);
    if (!admin) {
      return NextResponse.json({ error: 'INVALID', message: 'Admin account not found.' }, { status: 400 });
    }
    if (!isTeamLeadRole(admin.role_key || '')) {
      return NextResponse.json(
        {
          error: 'INVALID_ROLE',
          message: 'Only desk accounts with the Zone captain or Co-zone captain role can be assigned here.',
        },
        { status: 400 },
      );
    }

    if (admin.role !== 'admin' || !isTeamLeadRole(admin.role_key || '')) {
      return NextResponse.json({ error: 'ROLE_MISMATCH',
        message: 'Choose a desk account with the Zone captain or Co-zone captain role.' }, { status: 400 });
    }
    const { error } = await supabase.from('ops_team_leads').upsert(
      { team_id: teamId, admin_id: adminId, role },
      { onConflict: 'team_id,admin_id' },
    );
    if (error) return dbError(error);

    await logActivity({
      actor: gate.session,
      action: 'team.lead.add',
      summary: `${gate.session.fullName} set ${admin.full_name || admin.email} as ${role.replace(/_/g, ' ')} on “${team.name}”`,
      entityType: 'team',
      entityId: teamId,
      metadata: { adminId, role },
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  const { id: teamId } = await params;
  const body = await request.json().catch(() => ({}));
  const leadId = String(body.leadId ?? '').trim();
  const roleRaw = String(body.role ?? '');
  if (!leadId || !isTeamLeadRole(roleRaw)) {
    return NextResponse.json({ error: 'INVALID' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const lead = await supabase.from('ops_team_leads')
      .select('admin_id,admins!inner(role_key,role,status)').eq('team_id', teamId).eq('id', leadId)
      .eq('admins.status', 'active').eq('admins.role', 'admin')
      .in('admins.role_key', ['zone_captain','co_zone_captain']).maybeSingle();
    if (lead.error) return dbError(lead.error);
    if (!lead.data) return NextResponse.json({ error: 'ROLE_MISMATCH', message: 'Replace this assignment with an active captain account.' }, { status: 400 });
    const { error } = await supabase
      .from('ops_team_leads')
      .update({ role: roleRaw })
      .eq('id', leadId)
      .eq('team_id', teamId);
    if (error) return dbError(error);
    await logActivity({
      actor: gate.session,
      action: 'team.lead.role',
      summary: `${gate.session.fullName} updated a zone lead role to ${roleRaw}`,
      entityType: 'team',
      entityId: teamId,
      metadata: { leadId, role: roleRaw },
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  const { id: teamId } = await params;
  const leadId = request.nextUrl.searchParams.get('leadId') || '';
  if (!leadId) return NextResponse.json({ error: 'INVALID' }, { status: 400 });

  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('ops_team_leads').delete().eq('id', leadId).eq('team_id', teamId);
    if (error) return dbError(error);
    await logActivity({
      actor: gate.session,
      action: 'team.lead.remove',
      summary: `${gate.session.fullName} removed a zone lead from an operational space`,
      entityType: 'team',
      entityId: teamId,
      metadata: { leadId },
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
