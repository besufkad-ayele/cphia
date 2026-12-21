import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logActivity } from '@/app/lib/admin/activity';
import { verifyAdminSession } from '@/app/lib/admin/session';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

// Supervisors manage only the spaces they supervise. Captain assignments apply at once;
// everything else becomes a request that a super admin approves (migration 049).
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const uuid = z.string().uuid();
const kinds = {
  add_volunteers: z.object({
    registrationIds: z.array(uuid).min(1).max(20),
    assignmentRole: z.enum(['primary', 'backup']).default('primary'),
  }),
  remove_volunteer: z.object({ memberId: uuid }),
  add_captain: z.object({ adminId: uuid, role: z.enum(['zone_captain', 'co_zone_captain']) }),
  remove_captain: z.object({ leadId: uuid }),
  edit_space: z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      description: z.string().trim().max(2000).optional(),
      sector: z.string().trim().max(80).optional(),
      subsector: z.string().trim().max(80).optional(),
      requiredCount: z.number().int().min(0).max(5000).optional(),
      backupCount: z.number().int().min(0).max(5000).optional(),
    })
    .refine((x) => Object.values(x).some((v) => v !== undefined)),
} as const;
type Kind = keyof typeof kinds;
const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('assign'), team: uuid, members: z.array(uuid).min(1).max(200), lead: uuid.nullable() }),
  z.object({ action: z.literal('request'), team: uuid, kind: z.enum(Object.keys(kinds) as [Kind, ...Kind[]]), payload: z.record(z.string(), z.unknown()) }),
  z.object({ action: z.literal('cancel'), id: uuid }),
]);
const pendingLimit = 30;
const nameOf = (r: { first_name?: string | null; middle_name?: string | null; last_name?: string | null } | null) =>
  [r?.first_name, r?.middle_name, r?.last_name].filter(Boolean).join(' ') || 'Volunteer';
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

type Auth = { ok: true; s: NonNullable<Awaited<ReturnType<typeof verifyAdminSession>>> } | { ok: false; error: NextResponse };
async function supervisor(request: NextRequest): Promise<Auth> {
  const s = await verifyAdminSession(request, true);
  if (!s) return { ok: false, error: reply({ message: 'Please sign in again.' }, 401) };
  if (s.role !== 'admin' || !['supervisor', 'co_supervisor'].includes(s.roleKey))
    return { ok: false, error: reply({ message: 'Only supervisors can change their spaces.' }, 403) };
  return { ok: true, s };
}
async function ownTeam(db: ReturnType<typeof getSupabaseAdmin>, admin: string, team: string) {
  const { data, error } = await db
    .from('ops_teams')
    .select('id,name,cohort_id,description,sector,subsector,required_count,backup_count')
    .eq('id', team)
    .eq('status', 'active')
    .or(`supervisor_admin_id.eq.${admin},co_supervisor_admin_id.eq.${admin}`)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function GET(request: NextRequest) {
  const auth = await supervisor(request);
  if (!auth.ok) return auth.error;
  const db = getSupabaseAdmin();
  const params = request.nextUrl.searchParams;
  const parsed = uuid.safeParse(params.get('team'));
  if (!parsed.success) return reply({}, 400);
  try {
    const team = await ownTeam(db, auth.s.id, parsed.data);
    if (!team) return reply({ message: 'Space not found.' }, 404);

    // Volunteer search: approved members of the same event who are in no active space yet.
    const q = (params.get('q') || '').trim();
    if (q) {
      if (q.length < 3 || q.length > 40 || !/^[\p{L}\p{N} .'-]+$/u.test(q)) return reply({ results: [] });
      const { data, error } = await db
        .from('ops_cohort_members')
        .select('registration_id,registrations!inner(id,registration_id,first_name,middle_name,last_name,review_status)')
        .eq('cohort_id', team.cohort_id)
        .not('status', 'in', '(declined,withdrawn)')
        .eq('registrations.review_status', 'approved')
        .or(`registration_id.eq.${q.toUpperCase()},first_name.ilike.${q}*,last_name.ilike.${q}*`, { referencedTable: 'registrations' })
        .limit(25);
      if (error) throw error;
      const ids = (data ?? []).map((r) => r.registration_id as string);
      const taken = new Set<string>();
      if (ids.length) {
        const { data: placed, error: placedError } = await db
          .from('ops_team_members')
          .select('registration_id,ops_teams!inner(cohort_id,status)')
          .in('registration_id', ids)
          .eq('ops_teams.cohort_id', team.cohort_id)
          .eq('ops_teams.status', 'active');
        if (placedError) throw placedError;
        for (const p of placed ?? []) taken.add(p.registration_id as string);
      }
      return reply({
        results: (data ?? [])
          .filter((r) => !taken.has(r.registration_id as string))
          .slice(0, 10)
          .map((r) => {
            const v = one(r.registrations as never) as unknown as { id: string; registration_id: string; first_name?: string; middle_name?: string; last_name?: string };
            return { id: v.id, code: v.registration_id, name: nameOf(v) };
          }),
      });
    }

    const [members, leads, requests, captains] = await Promise.all([
      db
        .from('ops_team_members')
        .select('id,registration_id,captain_lead_id,assignment_role,registrations(registration_id,first_name,middle_name,last_name)')
        .eq('team_id', team.id),
      db.from('ops_team_leads').select('id,admin_id,role,admins(full_name)').eq('team_id', team.id),
      db
        .from('ops_team_requests')
        .select('id,kind,payload,status,note,created_at,decided_at')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false })
        .limit(30),
      params.get('captains') === '1'
        ? db
            .from('admins')
            .select('id,full_name')
            .eq('status', 'active')
            .eq('role', 'admin')
            .in('role_key', ['zone_captain', 'co_zone_captain'])
            .order('full_name')
            .limit(300)
        : Promise.resolve({ data: null, error: null }),
    ]);
    for (const r of [members, leads, captains]) if (r.error) throw r.error;
    const placed = new Set((leads.data ?? []).map((l) => l.admin_id as string));
    return reply({
      team: {
        id: team.id,
        name: team.name,
        description: team.description ?? '',
        sector: team.sector ?? '',
        subsector: team.subsector ?? '',
        requiredCount: team.required_count ?? 0,
        backupCount: team.backup_count ?? 0,
      },
      members: (members.data ?? [])
        .map((m) => ({
          id: m.id,
          code: (one(m.registrations as never) as { registration_id?: string } | null)?.registration_id ?? '',
          name: nameOf(one(m.registrations as never)),
          lead: m.captain_lead_id,
          backup: m.assignment_role === 'backup',
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      leads: (leads.data ?? []).map((l) => ({
        id: l.id,
        role: l.role,
        name: (one(l.admins as never) as { full_name?: string } | null)?.full_name || 'Captain',
      })),
      // Missing table means migration 049 is not applied yet: editing stays off, assignment works.
      requests: requests.error ? null : requests.data,
      captains: captains.data
        ? captains.data.filter((c) => !placed.has(c.id as string)).map((c) => ({ id: c.id, name: c.full_name || 'Captain' }))
        : undefined,
    });
  } catch {
    return reply({ message: 'Space data unavailable. Please retry.' }, 503);
  }
}

export async function POST(request: NextRequest) {
  const auth = await supervisor(request);
  if (!auth.ok) return auth.error;
  const s = auth.s;
  if (!request.headers.get('content-type')?.startsWith('application/json') || request.headers.get('sec-fetch-site') === 'cross-site')
    return reply({}, 400);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ message: 'Check the details and try again.' }, 400);
  const input = parsed.data;
  const db = getSupabaseAdmin();
  try {
    if (input.action === 'cancel') {
      const { data, error } = await db
        .from('ops_team_requests')
        .update({ status: 'cancelled', decided_by: s.id, decided_at: new Date().toISOString() })
        .eq('id', input.id)
        .eq('requested_by', s.id)
        .eq('status', 'pending')
        .select('id');
      if (error) throw error;
      if (!data?.length) return reply({ message: 'Only your waiting requests can be cancelled.' }, 409);
      return reply({ ok: true, message: 'Request cancelled.' });
    }

    const team = await ownTeam(db, s.id, input.team);
    if (!team) return reply({ message: 'You can only change spaces you supervise.' }, 403);

    if (input.action === 'assign') {
      const { error } = await db.rpc('assign_captain', {
        p_actor: s.id,
        p_team: team.id,
        p_members: input.members,
        p_lead: input.lead,
        p_until: null,
      });
      if (error?.code === 'P0001') return reply({ message: 'Choose volunteers and a captain from this space.' }, 409);
      if (error) throw error;
      await logActivity({
        actor: s,
        action: 'team.captain.assign',
        summary: `${s.fullName} ${input.lead ? 'assigned a captain to' : 'removed the captain from'} ${input.members.length} volunteer(s) in “${team.name}”`,
        entityType: 'team',
        entityId: team.id,
        metadata: { members: input.members.length, lead: input.lead },
        request,
      });
      return reply({ ok: true, message: input.lead ? 'Captain assigned.' : 'Captain removed.' });
    }

    const payload = kinds[input.kind].safeParse(input.payload);
    if (!payload.success) return reply({ message: 'Check the details and try again.' }, 400);
    const p = payload.data as Record<string, unknown>;
    // Refuse requests that name people outside this space before an admin ever sees them.
    if (input.kind === 'remove_volunteer') {
      const { data } = await db.from('ops_team_members').select('id').eq('id', p.memberId as string).eq('team_id', team.id).maybeSingle();
      if (!data) return reply({ message: 'That volunteer is not in this space.' }, 400);
    }
    if (input.kind === 'remove_captain') {
      const { data } = await db.from('ops_team_leads').select('id').eq('id', p.leadId as string).eq('team_id', team.id).maybeSingle();
      if (!data) return reply({ message: 'That captain is not in this space.' }, 400);
    }
    if (input.kind === 'add_captain') {
      const { data } = await db
        .from('admins')
        .select('id')
        .eq('id', p.adminId as string)
        .eq('status', 'active')
        .eq('role', 'admin')
        .in('role_key', ['zone_captain', 'co_zone_captain'])
        .maybeSingle();
      if (!data) return reply({ message: 'Choose an active captain account.' }, 400);
    }
    const { count, error: countError } = await db
      .from('ops_team_requests')
      .select('id', { count: 'exact', head: true })
      .eq('requested_by', s.id)
      .eq('status', 'pending');
    if (countError) throw countError;
    if ((count ?? 0) >= pendingLimit) return reply({ message: 'Too many requests waiting. Wait for decisions first.' }, 429);
    const { error } = await db.from('ops_team_requests').insert({ team_id: team.id, requested_by: s.id, kind: input.kind, payload: p });
    if (error) throw error;
    await logActivity({
      actor: s,
      action: 'team.request',
      summary: `${s.fullName} requested ${input.kind.replace('_', ' ')} for “${team.name}”`,
      entityType: 'team',
      entityId: team.id,
      metadata: { kind: input.kind },
      request,
    });
    return reply({ ok: true, message: 'Sent to an administrator for approval.' });
  } catch {
    return reply({ message: 'Could not save. Check migration 049 is applied, then retry.' }, 503);
  }
}
