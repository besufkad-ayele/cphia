import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logActivity } from '@/app/lib/admin/activity';
import { requireCapability } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { POST as addMembers, DELETE as removeMember } from '../teams/[id]/members/route';
import { POST as addLead, DELETE as removeLead } from '../teams/[id]/leads/route';
import { PATCH as editTeam } from '../teams/[id]/route';

// Super admins decide supervisor requests (migration 049). Approval runs the same admin
// routes the Teams screen uses, as the approving admin, so every existing rule applies.
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const decide = z.object({
  id: z.string().uuid(),
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(300).optional(),
});
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const nameOf = (r: { first_name?: string | null; last_name?: string | null } | null) =>
  [r?.first_name, r?.last_name].filter(Boolean).join(' ') || 'Volunteer';
type Request = { id: string; team_id: string; kind: string; payload: Record<string, unknown>; requested_by: string };

export async function GET(request: NextRequest) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('ops_team_requests')
    .select('id,team_id,kind,payload,created_at,requested_by,ops_teams(name),admins!ops_team_requests_requested_by_fkey(full_name)')
    .eq('status', 'pending')
    .order('created_at')
    .limit(100);
  if (error) return reply({ requests: null });
  // Readable labels for the people a request names.
  const regs = new Set<string>(), members = new Set<string>(), admins = new Set<string>(), leads = new Set<string>();
  for (const r of data ?? []) {
    const p = r.payload as Record<string, unknown>;
    if (Array.isArray(p.registrationIds)) for (const id of p.registrationIds) regs.add(String(id));
    if (p.memberId) members.add(String(p.memberId));
    if (p.adminId) admins.add(String(p.adminId));
    if (p.leadId) leads.add(String(p.leadId));
  }
  const [r1, r2, r3, r4] = await Promise.all([
    regs.size ? db.from('registrations').select('id,registration_id,first_name,last_name').in('id', [...regs]) : { data: [] },
    members.size
      ? db.from('ops_team_members').select('id,registrations(registration_id,first_name,last_name)').in('id', [...members])
      : { data: [] },
    admins.size ? db.from('admins').select('id,full_name').in('id', [...admins]) : { data: [] },
    leads.size ? db.from('ops_team_leads').select('id,admins(full_name)').in('id', [...leads]) : { data: [] },
  ]);
  const label = new Map<string, string>();
  for (const v of r1.data ?? []) label.set(v.id, nameOf(v) + ' · ' + v.registration_id);
  for (const m of r2.data ?? []) {
    const v = one(m.registrations as never) as { registration_id?: string; first_name?: string; last_name?: string } | null;
    label.set(m.id, nameOf(v) + (v?.registration_id ? ' · ' + v.registration_id : ''));
  }
  for (const a of r3.data ?? []) label.set(a.id, a.full_name || 'Captain');
  for (const l of r4.data ?? []) label.set(l.id, (one(l.admins as never) as { full_name?: string } | null)?.full_name || 'Captain');
  return reply({
    requests: (data ?? []).map((r) => {
      const p = r.payload as Record<string, unknown>;
      const names = [
        ...(Array.isArray(p.registrationIds) ? p.registrationIds.map((id) => label.get(String(id)) || 'Volunteer') : []),
        ...[p.memberId, p.adminId, p.leadId].filter(Boolean).map((id) => label.get(String(id)) || 'Unknown'),
      ];
      return {
        id: r.id,
        kind: r.kind,
        team: (one(r.ops_teams as never) as { name?: string } | null)?.name || 'Space',
        teamId: r.team_id,
        by: (one(r.admins as never) as { full_name?: string } | null)?.full_name || 'Supervisor',
        at: r.created_at,
        names,
        changes: r.kind === 'edit_space' ? p : r.kind === 'add_volunteers' ? { as: p.assignmentRole } : r.kind === 'add_captain' ? { role: p.role } : {},
      };
    }),
  });
}

/** Runs one existing admin route with the approving admin's own session. */
async function run(
  request: NextRequest,
  handler: (r: NextRequest, c: { params: Promise<{ id: string }> }) => Promise<Response>,
  team: string,
  method: string,
  path: string,
  body?: unknown,
) {
  const forwarded = new NextRequest(new URL(path, request.url), {
    method,
    headers: {
      cookie: request.headers.get('cookie') ?? '',
      'content-type': 'application/json',
      'user-agent': request.headers.get('user-agent') ?? '',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handler(forwarded, { params: Promise.resolve({ id: team }) });
}

async function apply(request: NextRequest, r: Request) {
  const t = r.team_id, p = r.payload, base = '/api/admin/teams/' + t;
  if (r.kind === 'add_volunteers')
    return run(request, addMembers, t, 'POST', base + '/members', {
      registrationIds: p.registrationIds,
      assignmentRole: p.assignmentRole,
    });
  if (r.kind === 'remove_volunteer')
    return run(request, removeMember, t, 'DELETE', base + '/members?memberId=' + encodeURIComponent(String(p.memberId)));
  if (r.kind === 'add_captain') return run(request, addLead, t, 'POST', base + '/leads', { adminId: p.adminId, role: p.role });
  if (r.kind === 'remove_captain')
    return run(request, removeLead, t, 'DELETE', base + '/leads?leadId=' + encodeURIComponent(String(p.leadId)));
  // Space details: start from the current row so only the requested fields change.
  const { data: team, error } = await getSupabaseAdmin()
    .from('ops_teams')
    .select('cohort_id,name,code,description,sector,subsector,supervisor_admin_id,co_supervisor_admin_id,status,is_lost_and_found,required_count,backup_count')
    .eq('id', t)
    .maybeSingle();
  if (error || !team) return reply({ message: 'Space not found.' }, 404);
  return run(request, editTeam, t, 'PATCH', base, {
    cohortId: team.cohort_id,
    name: p.name ?? team.name,
    code: team.code ?? '',
    description: p.description ?? team.description ?? '',
    sector: p.sector ?? team.sector ?? '',
    subsector: p.subsector ?? team.subsector ?? '',
    supervisorAdminId: team.supervisor_admin_id,
    coSupervisorAdminId: team.co_supervisor_admin_id,
    status: team.status,
    isLostAndFound: team.is_lost_and_found,
    requiredCount: p.requiredCount ?? team.required_count ?? 0,
    backupCount: p.backupCount ?? team.backup_count ?? 0,
  });
}

export async function POST(request: NextRequest) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  if (!request.headers.get('content-type')?.startsWith('application/json') || request.headers.get('sec-fetch-site') === 'cross-site')
    return reply({}, 400);
  const parsed = decide.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ message: 'Check the decision and try again.' }, 400);
  const { id, decision, note } = parsed.data;
  const db = getSupabaseAdmin();
  const { data: r, error } = await db
    .from('ops_team_requests')
    .select('id,team_id,kind,payload,requested_by')
    .eq('id', id)
    .eq('status', 'pending')
    .maybeSingle();
  if (error) return reply({ message: 'Requests unavailable. Check migration 049.' }, 503);
  if (!r) return reply({ message: 'This request was already decided.' }, 409);
  if (decision === 'approve') {
    const result = await apply(request, r as Request);
    if (!result.ok) {
      const detail = await result.json().catch(() => ({}));
      return reply(
        { message: (detail as { message?: string }).message || 'The change was refused. The request is still waiting.' },
        result.status === 401 || result.status === 403 ? 403 : 409,
      );
    }
  }
  const { data: done, error: saveError } = await db
    .from('ops_team_requests')
    .update({ status: decision === 'approve' ? 'approved' : 'rejected', decided_by: gate.session.id, decided_at: new Date().toISOString(), note: note || null })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id');
  if (saveError || !done?.length)
    return reply({ message: decision === 'approve' ? 'Change applied, but the request could not be closed. Refresh.' : 'Could not save.' }, 409);
  await logActivity({
    actor: gate.session,
    action: 'team.request.' + decision,
    summary: `${gate.session.fullName} ${decision === 'approve' ? 'approved' : 'rejected'} a supervisor request (${r.kind.replace('_', ' ')})`,
    entityType: 'team',
    entityId: r.team_id,
    metadata: { request: id, kind: r.kind },
    request,
  });
  return reply({ ok: true, message: decision === 'approve' ? 'Approved and applied.' : 'Rejected.' });
}
