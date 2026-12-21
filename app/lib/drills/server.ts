import { NextResponse, after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { verifyAdminSession, type AdminSession } from '@/app/lib/admin/session';
import { verifyPortalSession, portalUnauthorized } from '@/app/lib/portal/session';
import { isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { chunks, readAll } from '@/app/lib/supabase/read-all';
import { deliver } from '@/app/lib/tracking/notify';
import { logActivity } from '@/app/lib/admin/activity';
import {
  ADMINS_AFTER,
  DRILL_MINUTES,
  captainMayAnswer,
  coverage,
  stage,
  supervisorMayAnswer,
  type Link,
} from './model';

type Db = ReturnType<typeof getSupabaseAdmin>;
type Drill = { id: string; event: string; teams: string[]; started_by: string | null; started_name: string; started_at: string; ends_at: string; ended_at: string | null };
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const missing = (e: { code?: string } | null) => !!e && ['42P01', 'PGRST205', 'PGRST202'].includes(e.code ?? '');
const uuid = z.string().uuid();
const deskInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), event: uuid, teams: z.array(uuid).max(200).default([]) }),
  z.object({ action: z.literal('end'), drill: uuid }),
  z.object({ action: z.literal('answer'), drill: uuid, volunteers: z.array(uuid).min(1).max(500) }),
]);
const live = (d: Drill, now: number) => !d.ended_at && Date.parse(d.ends_at) > now;
const isManager = (s: AdminSession) =>
  !isTeamScopedLead(s) && (s.role === 'super_admin' || s.permissions.includes('alerts.manage'));

function check<T>(r: { data: T; error: unknown }) {
  if (r.error) throw r.error;
  return r.data;
}
async function activeDrills(db: Db, now: number) {
  const rows = check(await db.from('chain_drills').select('*').is('ended_at', null).order('started_at')) as Drill[] | null;
  return (rows ?? []).filter((d) => live(d, now));
}
function push(tasks: { person: string; id: string; text: string; to: '/portal' | '/leadership' | '/admin/alerts' }[]) {
  if (process.env.TRACKING_MODE !== 'live' || !tasks.length) return;
  after(async () => {
    for (let i = 0; i < tasks.length; i += 10)
      await Promise.all(
        tasks.slice(i, i + 10).map(({ to, ...task }) => deliver(task, to).catch(() => console.error('drill_push_failed'))),
      );
  });
}

/** The chain as it stands now, for every approved volunteer in the chosen teams. */
async function snapshot(db: Db, drill: string, event: string, chosen: string[]) {
  const teams = check(
    await db.from('ops_teams').select('id').eq('cohort_id', event).eq('status', 'active'),
  ) as { id: string }[] | null;
  const scope = new Set((teams ?? []).map((t) => t.id).filter((t) => !chosen.length || chosen.includes(t)));
  if (chosen.some((t) => !scope.has(t))) return null;
  const people = await readAll<{ learner: string; teams: string[] }>((from, to) =>
    db
      .from('training_directory')
      .select('learner,teams')
      .eq('cohort_id', event)
      .eq('role', 'Volunteer')
      .order('learner')
      .range(from, to),
  );
  if (people.error) throw people.error;
  const chain = await readAll<{ team_id: string; registration_id: string; admin_id: string; role_key: string; captain_id: string | null }>(
    (from, to) =>
      db
        .from('leadership_scope')
        .select('team_id,registration_id,admin_id,role_key,captain_id')
        .eq('cohort_id', event)
        .order('team_id')
        .order('registration_id')
        .order('admin_id')
        .range(from, to),
  );
  if (chain.error) throw chain.error;
  const leads = new Map<string, { captain: string | null; supervisors: Set<string> }>();
  for (const r of chain.data) {
    const key = r.team_id + ':' + r.registration_id;
    const entry = leads.get(key) ?? { captain: null, supervisors: new Set<string>() };
    if (r.captain_id) entry.captain = r.captain_id;
    if (r.role_key === 'supervisor' || r.role_key === 'co_supervisor') entry.supervisors.add(r.admin_id);
    leads.set(key, entry);
  }
  const links: Omit<Link, 'checked_in_at' | 'captain_at' | 'supervisor_at'>[] = [];
  for (const p of people.data) {
    const volunteer = p.learner.slice(2);
    for (const team of p.teams.filter((t) => scope.has(t))) {
      const lead = leads.get(team + ':' + volunteer);
      links.push({ drill_id: drill, team_id: team, volunteer, captain: lead?.captain ?? null, supervisors: [...(lead?.supervisors ?? [])] });
    }
  }
  return links;
}

async function report(db: Db, drill: Drill, now: number) {
  const links = await readAll<Link>((from, to) =>
    db.from('chain_drill_links').select('*').eq('drill_id', drill.id).order('team_id').order('volunteer').range(from, to),
  );
  if (links.error) throw links.error;
  const teamIds = [...new Set(links.data.map((l) => l.team_id))];
  const adminIds = [...new Set(links.data.flatMap((l) => [l.captain, ...l.supervisors]).filter((x): x is string => !!x))];
  const teams = new Map<string, string>();
  for (const part of chunks(teamIds)) {
    for (const t of (check(await db.from('ops_teams').select('id,name').in('id', part)) ?? []) as { id: string; name: string }[])
      teams.set(t.id, t.name);
  }
  const admins = new Map<string, string>();
  for (const part of chunks(adminIds)) {
    for (const a of (check(await db.from('admins').select('id,full_name').in('id', part)) ?? []) as { id: string; full_name: string }[])
      admins.set(a.id, a.full_name);
  }
  // Phones registered for notifications. Without the tracking table, nobody counts as registered.
  const phones = await readAll<{ key: string }>((from, to) =>
    db.from('tracking_entries').select('key').eq('kind', 'push').order('key').range(from, to),
  );
  return coverage(links.data, { teams, admins }, new Set(phones.error ? [] : phones.data.map((p) => p.key)), now);
}

export async function drillDesk(request: NextRequest) {
  if (process.env.TRACKING_MODE === 'sample') return reply({ message: 'Drills use the live database and are off in practice mode.' }, 503);
  const s = await verifyAdminSession(request, true);
  if (!s) return reply({ message: 'Please sign in again.' }, 401);
  if (request.method === 'POST' && request.headers.get('sec-fetch-site') === 'cross-site') return reply({}, 403);
  const db = getSupabaseAdmin();
  const now = Date.now();
  const manager = isManager(s);
  const lead = isTeamScopedLead(s);
  try {
    if (request.method === 'GET') {
      const active = await activeDrills(db, now);
      if (manager) {
        const recent = (check(
          await db.from('chain_drills').select('*').order('started_at', { ascending: false }).limit(10),
        ) ?? []) as Drill[];
        const wanted = request.nextUrl.searchParams.get('drill');
        const shown = recent.find((d) => d.id === wanted) ?? active.at(-1) ?? recent[0];
        const events = check(await db.from('ops_cohorts').select('id,code,name').order('code')) ?? [];
        const teams = check(await db.from('ops_teams').select('id,name,cohort_id').eq('status', 'active').order('name')) ?? [];
        return reply({
          manager: true,
          events,
          teams,
          recent: recent.map((d) => ({ ...d, live: live(d, now) })),
          shown: shown ? { ...shown, live: live(shown, now), coverage: await report(db, shown, now) } : null,
        });
      }
      if (!lead || !active.length) return reply({ manager: false, pending: [] });
      const me = s.id;
      const captain = s.roleKey.includes('captain');
      const pending: { drill: string; team: string; volunteer: string; checkedIn: string; stage: string }[] = [];
      for (const d of active) {
        const rows = (check(
          captain
            ? await db.from('chain_drill_links').select('*').eq('drill_id', d.id).eq('captain', me).not('checked_in_at', 'is', null).is('captain_at', null).is('supervisor_at', null).limit(500)
            : await db.from('chain_drill_links').select('*').eq('drill_id', d.id).contains('supervisors', [me]).not('checked_in_at', 'is', null).is('captain_at', null).is('supervisor_at', null).limit(2000),
        ) ?? []) as Link[];
        for (const l of rows)
          if (captain ? captainMayAnswer(l, me) : supervisorMayAnswer(l, me, now))
            pending.push({ drill: d.id, team: l.team_id, volunteer: l.volunteer, checkedIn: l.checked_in_at!, stage: stage(l, now) });
      }
      // Only drills this lead is part of are shown to them.
      const involved: Drill[] = [];
      for (const d of active) {
        if (pending.some((p) => p.drill === d.id)) {
          involved.push(d);
          continue;
        }
        const q = db.from('chain_drill_links').select('volunteer').eq('drill_id', d.id);
        const any = check(await (captain ? q.eq('captain', me) : q.contains('supervisors', [me])).limit(1)) as unknown[] | null;
        if (any?.length) involved.push(d);
      }
      const ids = [...new Set(pending.map((p) => p.volunteer))];
      const names = new Map<string, string>();
      for (const part of chunks(ids)) {
        const rows = (check(await db.from('registrations').select('id,first_name,last_name').in('id', part)) ?? []) as { id: string; first_name: string; last_name: string }[];
        for (const r of rows) names.set(r.id, [r.first_name, r.last_name].filter(Boolean).join(' '));
      }
      return reply({
        manager: false,
        active: involved.map((d) => ({ id: d.id, endsAt: d.ends_at })),
        pending: pending.slice(0, 500).map((p) => ({ ...p, name: names.get(p.volunteer) || 'Volunteer' })),
      });
    }
    const parsed = deskInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply({ message: 'Invalid drill request.' }, 400);
    const input = parsed.data;
    if (input.action === 'answer') {
      if (!lead) return reply({}, 403);
      const drill = (await activeDrills(db, now)).find((d) => d.id === input.drill);
      if (!drill) return reply({ message: 'This drill has ended.' }, 409);
      const at = new Date(now).toISOString();
      let answered = 0;
      if (s.roleKey.includes('captain')) {
        const done = check(
          await db
            .from('chain_drill_links')
            .update({ captain_at: at })
            .eq('drill_id', drill.id)
            .eq('captain', s.id)
            .in('volunteer', input.volunteers)
            .not('checked_in_at', 'is', null)
            .is('captain_at', null)
            .is('supervisor_at', null)
            .select('volunteer'),
        ) as unknown[] | null;
        answered = done?.length ?? 0;
      } else {
        const rows = (check(
          await db.from('chain_drill_links').select('*').eq('drill_id', drill.id).contains('supervisors', [s.id]).in('volunteer', input.volunteers),
        ) ?? []) as Link[];
        for (const l of rows.filter((l) => supervisorMayAnswer(l, s.id, now))) {
          const done = check(
            await db
              .from('chain_drill_links')
              .update({ supervisor_at: at })
              .eq('drill_id', drill.id)
              .eq('team_id', l.team_id)
              .eq('volunteer', l.volunteer)
              .is('captain_at', null)
              .is('supervisor_at', null)
              .select('volunteer'),
          ) as unknown[] | null;
          answered += done?.length ?? 0;
        }
      }
      return reply({ ok: true, answered });
    }
    if (!manager) return reply({ message: 'Only the event desk can run drills.' }, 403);
    if (input.action === 'end') {
      check(await db.from('chain_drills').update({ ended_at: new Date(now).toISOString() }).eq('id', input.drill).is('ended_at', null));
      return reply({ ok: true });
    }
    if ((await activeDrills(db, now)).some((d) => d.event === input.event))
      return reply({ message: 'A drill is already running for this event. End it first.' }, 409);
    const created = check(
      await db
        .from('chain_drills')
        .insert({
          event: input.event,
          teams: input.teams,
          started_by: s.id,
          started_name: s.fullName,
          ends_at: new Date(now + DRILL_MINUTES * 60000).toISOString(),
        })
        .select('*')
        .single(),
    ) as Drill;
    const links = await snapshot(db, created.id, input.event, input.teams).catch(async (e) => {
      await db.from('chain_drills').delete().eq('id', created.id);
      throw e;
    });
    if (!links?.length) {
      await db.from('chain_drills').delete().eq('id', created.id);
      return reply({ message: links ? 'Nobody to drill: these teams have no approved volunteers.' : 'Choose teams from this event.' }, 400);
    }
    for (const part of chunks(links, 1000)) {
      const { error } = await db.from('chain_drill_links').insert(part);
      if (error) {
        await db.from('chain_drills').delete().eq('id', created.id);
        throw error;
      }
    }
    await logActivity({
      actor: s,
      action: 'drill.start',
      summary: s.fullName + ' started a chain drill for ' + links.length + ' volunteers',
      entityType: 'chain_drill',
      entityId: created.id,
      metadata: { event: input.event, teams: input.teams.length, volunteers: links.length },
      request,
    });
    const leads = [...new Set(links.flatMap((l) => [l.captain, ...l.supervisors]).filter((x): x is string => !!x))];
    push([
      ...[...new Set(links.map((l) => l.volunteer))].map((v) => ({
        person: 'v:' + v,
        id: 'drill:' + created.id + ':start:v:' + v,
        text: "Chain drill. This is a practice: open the CPHIA app and tap I'm here.",
        to: '/portal' as const,
      })),
      ...leads.map((a) => ({
        person: 'a:' + a,
        id: 'drill:' + created.id + ':start:a:' + a,
        text: 'Chain drill started. Answer your volunteers in the CPHIA app as they check in.',
        to: '/leadership' as const,
      })),
    ]);
    return reply({ ok: true, id: created.id, volunteers: links.length });
  } catch (e) {
    if (missing(e as { code?: string })) return reply({ message: 'Drills need migration 047. Ask the super admin.' }, 503);
    console.error('drill_failed', (e as { code?: string }).code);
    return reply({ message: 'The drill could not be updated. Please retry.' }, 503);
  }
}

export async function drillPortal(request: NextRequest) {
  if (process.env.TRACKING_MODE === 'sample') return reply({ drill: null });
  const s = await verifyPortalSession(request);
  if (!s) return portalUnauthorized();
  const db = getSupabaseAdmin();
  const now = Date.now();
  try {
    const rows = (check(
      await db
        .from('chain_drill_links')
        .select('*,chain_drills!inner(ends_at,ended_at)')
        .eq('volunteer', s.registrationUuid)
        .is('chain_drills.ended_at', null)
        .gt('chain_drills.ends_at', new Date(now).toISOString()),
    ) ?? []) as (Link & { chain_drills: { ends_at: string } })[];
    if (!rows.length) return reply({ drill: null });
    const drill = rows[0].drill_id;
    const mine = rows.filter((r) => r.drill_id === drill);
    if (request.method === 'POST') {
      const at = new Date(now).toISOString();
      const done = check(
        await db
          .from('chain_drill_links')
          .update({ checked_in_at: at })
          .eq('drill_id', drill)
          .eq('volunteer', s.registrationUuid)
          .is('checked_in_at', null)
          .select('captain,supervisors'),
      ) as { captain: string | null; supervisors: string[] }[] | null;
      // The captain hears once per drill; with no captain, the supervisors do.
      push(
        (done ?? []).flatMap((l) =>
          (l.captain ? [l.captain] : l.supervisors).map((a) => ({
            person: 'a:' + a,
            id: 'drill:' + drill + ':checkin:' + a,
            text: 'Chain drill: your volunteers are checking in. Answer them in the CPHIA app.',
            to: '/leadership' as const,
          })),
        ),
      );
      return reply({ ok: true });
    }
    const answered = mine.find((l) => l.captain_at || l.supervisor_at);
    return reply({
      drill,
      endsAt: rows[0].chain_drills.ends_at,
      checkedIn: mine.some((l) => l.checked_in_at),
      answeredBy: answered ? (answered.captain_at ? 'your captain' : 'your supervisor') : null,
    });
  } catch (e) {
    if (missing(e as { code?: string })) return reply({ drill: null });
    return reply({ message: 'Drill status unavailable.' }, 503);
  }
}

/** Runs with the alert sender: calls the supervisor at 2 minutes and the drill's admin at 5. */
export async function drillTick(db: Db, now: number) {
  let drills: Drill[];
  try {
    drills = await activeDrills(db, now);
  } catch (e) {
    if (missing(e as { code?: string })) return;
    throw e;
  }
  for (const d of drills) {
    const late = (ms: number) => new Date(now - ms).toISOString();
    const waiting = (check(
      await db
        .from('chain_drill_links')
        .select('*')
        .eq('drill_id', d.id)
        .is('captain_at', null)
        .is('supervisor_at', null)
        .not('checked_in_at', 'is', null)
        .limit(5000),
    ) ?? []) as Link[];
    const supervisors = new Set<string>();
    const callSupervisor: Link[] = [];
    let callAdmins = false;
    for (const l of waiting) {
      const st = stage(l, now);
      if ((st === 'supervisor' || st === 'admins') && !l.supervisor_called_at && l.supervisors.length) {
        l.supervisors.forEach((x) => supervisors.add(x));
        callSupervisor.push(l);
      }
      if (st === 'admins' && !l.admins_called_at && Date.parse(l.checked_in_at!) <= now - ADMINS_AFTER) callAdmins = true;
    }
    for (const a of supervisors)
      await deliver(
        { person: 'a:' + a, id: 'drill:' + d.id + ':supervisor:' + a, text: 'Chain drill: check-ins are waiting for an answer. Open the CPHIA app.' },
        '/leadership',
      ).catch(() => console.error('drill_push_failed'));
    for (const l of callSupervisor)
      await db.from('chain_drill_links').update({ supervisor_called_at: new Date(now).toISOString() })
        .eq('drill_id', d.id).eq('team_id', l.team_id).eq('volunteer', l.volunteer);
    if (callAdmins && d.started_by) {
      await deliver(
        { person: 'a:' + d.started_by, id: 'drill:' + d.id + ':admins', text: 'Chain drill: some check-ins reached admins unanswered. Open the coverage map.' },
        '/admin/alerts',
      ).catch(() => console.error('drill_push_failed'));
      await db.from('chain_drill_links').update({ admins_called_at: new Date(now).toISOString() })
        .eq('drill_id', d.id).is('captain_at', null).is('supervisor_at', null).is('admins_called_at', null)
        .lte('checked_in_at', late(ADMINS_AFTER));
    }
  }
}
