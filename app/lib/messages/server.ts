import { NextResponse, after, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { verifyAdminSession, type AdminSession } from '@/app/lib/admin/session';
import { verifyPortalSession, portalUnauthorized } from '@/app/lib/portal/session';
import { assignments } from '@/app/lib/admin/leadership';
import { chunks, readAll } from '@/app/lib/supabase/read-all';
import { deliver } from '@/app/lib/tracking/notify';
import { logActivity } from '@/app/lib/admin/activity';
import {
  audienceLabel,
  messageInput,
  rolesFor,
  senderKind,
  senderTitle,
  uniqueRecipients,
  type AudienceRole,
  type InboxItem,
  type SenderKind,
  type SentItem,
} from './model';

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const missing = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202');
const notReady = () => reply({ message: 'Team messages need migration 046. Ask the super admin.' }, 503);
const HOURLY_LIMIT = 30;
const directoryRole: Record<AudienceRole, string> = {
  Volunteers: 'Volunteer',
  'Zone captains': 'Zone captain',
  Supervisors: 'Supervisor',
};
type Db = ReturnType<typeof getSupabaseAdmin>;

async function inbox(db: Db, person: string) {
  const [list, unread] = await Promise.all([
    db
      .from('team_message_recipients')
      .select('message_id,read_at,team_messages(body,sender_name,sender_role,created_at)')
      .eq('person', person)
      .order('created_at', { ascending: false })
      .limit(30),
    db
      .from('team_message_recipients')
      .select('message_id', { count: 'exact', head: true })
      .eq('person', person)
      .is('read_at', null),
  ]);
  if (list.error || unread.error) throw list.error || unread.error;
  const items: InboxItem[] = (list.data ?? []).flatMap((row) => {
    const m = Array.isArray(row.team_messages) ? row.team_messages[0] : row.team_messages;
    return m
      ? [{ id: row.message_id, body: m.body, from: m.sender_name, role: m.sender_role, at: m.created_at, read: !!row.read_at }]
      : [];
  });
  return { items, unread: unread.count ?? 0 };
}

async function markRead(db: Db, person: string, ids: string[]) {
  const { error } = await db
    .from('team_message_recipients')
    .update({ read_at: new Date().toISOString() })
    .eq('person', person)
    .in('message_id', ids)
    .is('read_at', null);
  if (error) throw error;
}

/** The teams a sender may choose from: every active team for the desk, their own for leads. */
async function senderTeams(db: Db, s: AdminSession, kind: SenderKind) {
  if (kind === 'admin') {
    const { data, error } = await readAll<{ id: string; name: string; cohort_id: string }>((from, to) =>
      db.from('ops_teams').select('id,name,cohort_id').eq('status', 'active').order('id').range(from, to),
    );
    if (error) throw error;
    return { teams: data, rows: [] as Awaited<ReturnType<typeof assignments>> };
  }
  const rows = await assignments(db, { admin_id: s.id });
  const ids = [...new Set(rows.map((r) => r.team_id))];
  const teams: { id: string; name: string; cohort_id: string }[] = [];
  for (const part of chunks(ids)) {
    const { data, error } = await db.from('ops_teams').select('id,name,cohort_id').in('id', part);
    if (error) throw error;
    teams.push(...(data ?? []));
  }
  return { teams, rows };
}

/** Everyone the message reaches. Leads reach only their own people, through leadership_scope. */
async function resolve(
  db: Db,
  s: AdminSession,
  kind: SenderKind,
  input: { roles: AudienceRole[]; teams: string[]; event?: string },
  scope: Awaited<ReturnType<typeof senderTeams>>,
) {
  if (input.roles.some((r) => !rolesFor[kind].includes(r))) return null;
  const known = new Set(scope.teams.map((t) => t.id));
  if (input.teams.some((t) => !known.has(t))) return null;
  const people: string[] = [];
  if (kind === 'admin') {
    if (!input.event) return null;
    if (input.teams.some((t) => scope.teams.find((x) => x.id === t)?.cohort_id !== input.event)) return null;
    const { data, error } = await readAll<{ learner: string; teams: string[] }>((from, to) => {
      let q = db
        .from('training_directory')
        .select('learner,teams')
        .eq('cohort_id', input.event!)
        .in('role', input.roles.map((r) => directoryRole[r]));
      if (input.teams.length) q = q.overlaps('teams', input.teams);
      return q.order('learner').range(from, to);
    });
    if (error) throw error;
    people.push(...data.map((p) => p.learner));
  } else {
    const rows = scope.rows.filter((r) => !input.teams.length || input.teams.includes(r.team_id));
    if (input.roles.includes('Volunteers')) people.push(...rows.map((r) => 'v:' + r.registration_id));
    if (input.roles.includes('Zone captains')) {
      people.push(...rows.filter((r) => r.captain_id).map((r) => 'a:' + r.captain_id));
      // Captains placed in the supervisor's teams who have no volunteers assigned yet.
      const teams = [...new Set(rows.map((r) => r.team_id))];
      for (const part of chunks(teams)) {
        const { data, error } = await db
          .from('ops_team_leads')
          .select('admin_id,admins!inner(status,role_key)')
          .in('team_id', part)
          .eq('admins.status', 'active')
          .in('admins.role_key', ['zone_captain', 'co_zone_captain']);
        if (error) throw error;
        people.push(...(data ?? []).map((l) => 'a:' + l.admin_id));
      }
    }
  }
  return uniqueRecipients(people, 'a:' + s.id);
}

async function sentList(db: Db, s: AdminSession, names: Map<string, string>) {
  const { data, error } = await db
    .from('team_messages')
    .select('id,body,audience,created_at')
    .eq('sender', s.id)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  const ids = (data ?? []).map((m) => m.id);
  const reads = ids.length ? await db.rpc('team_message_reads', { p_ids: ids }) : { data: [], error: null };
  if (reads.error) throw reads.error;
  type Reads = { message_id: string; total: number; seen: number };
  const counts = new Map<string, Reads>(((reads.data ?? []) as Reads[]).map((r) => [r.message_id, r]));
  return (data ?? []).map(
    (m): SentItem => ({
      id: m.id,
      body: m.body,
      at: m.created_at,
      audience: audienceLabel(m.audience, names),
      total: Number(counts.get(m.id)?.total ?? 0),
      seen: Number(counts.get(m.id)?.seen ?? 0),
    }),
  );
}

function push(message: string, people: string[], from: string) {
  if (process.env.TRACKING_MODE !== 'live') return;
  after(async () => {
    for (let i = 0; i < people.length; i += 10)
      await Promise.all(
        people.slice(i, i + 10).map((person) =>
          deliver(
            { person, id: 'message:' + message + ':' + person, text: 'New message from ' + from + '. Open the CPHIA app.' },
            person.startsWith('v:') ? '/portal' : '/leadership?view=messages',
          ).catch(() => console.error('message_push_failed')),
        ),
      );
  });
}

export async function portalMessages(request: NextRequest) {
  const s = await verifyPortalSession(request);
  if (!s) return portalUnauthorized();
  const db = getSupabaseAdmin();
  const me = 'v:' + s.registrationUuid;
  try {
    if (request.method === 'POST') {
      const input = messageInput.safeParse(await request.json().catch(() => null));
      if (!input.success || input.data.action !== 'read') return reply({ message: 'Invalid request.' }, 400);
      await markRead(db, me, input.data.ids);
      return reply({ ok: true });
    }
    return reply(await inbox(db, me));
  } catch (e) {
    if (missing(e as { code?: string })) return notReady();
    return reply({ message: 'Messages are unavailable. Please retry.' }, 503);
  }
}

export async function deskMessages(request: NextRequest) {
  const s = await verifyAdminSession(request, true);
  if (!s) return reply({ message: 'Please sign in again.' }, 401);
  if (request.method === 'POST' && request.headers.get('sec-fetch-site') === 'cross-site') return reply({}, 403);
  const db = getSupabaseAdmin();
  const me = 'a:' + s.id;
  const kind = senderKind(s);
  try {
    if (request.method === 'GET') {
      const own = await inbox(db, me);
      if (!kind) return reply({ ...own, kind: null });
      const scope = await senderTeams(db, s, kind);
      const names = new Map(scope.teams.map((t) => [t.id, t.name]));
      const events =
        kind === 'admin'
          ? ((await db.from('ops_cohorts').select('id,code,name').order('code')).data ?? [])
          : [];
      return reply({
        ...own,
        kind,
        roles: rolesFor[kind],
        teams: scope.teams.map((t) => ({ id: t.id, name: t.name, event: t.cohort_id })).sort((a, b) => a.name.localeCompare(b.name)),
        events,
        sent: await sentList(db, s, names),
      });
    }
    const parsed = messageInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply({ message: 'Check the message and who it goes to.' }, 400);
    const input = parsed.data;
    if (input.action === 'read') {
      await markRead(db, me, input.ids);
      return reply({ ok: true });
    }
    if (!kind) return reply({ message: 'Your account cannot send team messages.' }, 403);
    const scope = await senderTeams(db, s, kind);
    const people = await resolve(db, s, kind, input, scope);
    if (!people) return reply({ message: 'Choose people and teams you lead.' }, 403);
    if (input.action === 'preview') return reply({ count: people.length });
    if (!input.body) return reply({ message: 'Write a message first.' }, 400);
    if (!people.length) return reply({ message: 'Nobody matches this choice yet.' }, 400);
    const since = new Date(Date.now() - 3600000).toISOString();
    const recent = await db
      .from('team_messages')
      .select('id', { count: 'exact', head: true })
      .eq('sender', s.id)
      .gte('created_at', since);
    if (recent.error) throw recent.error;
    if ((recent.count ?? 0) >= HOURLY_LIMIT)
      return reply({ message: 'You have sent ' + HOURLY_LIMIT + ' messages in the last hour. Please wait.' }, 429);
    const audience = { roles: input.roles, teams: input.teams, event: kind === 'admin' ? input.event : undefined };
    const created = await db
      .from('team_messages')
      .insert({
        sender: s.id,
        sender_name: s.fullName,
        sender_role: senderTitle[kind],
        audience,
        body: input.body,
        recipients: people.length,
      })
      .select('id')
      .single();
    if (created.error) throw created.error;
    const id = created.data.id as string;
    for (const part of chunks(people, 1000)) {
      const { error } = await db.from('team_message_recipients').insert(part.map((person) => ({ message_id: id, person })));
      if (error) {
        // Nobody sees a half-sent message.
        await db.from('team_messages').delete().eq('id', id);
        throw error;
      }
    }
    await logActivity({
      actor: s,
      action: 'message.send',
      summary: s.fullName + ' sent a team message to ' + people.length + ' people',
      entityType: 'team_message',
      entityId: id,
      metadata: { recipients: people.length, roles: input.roles, teams: input.teams.length, event: audience.event ?? null },
      request,
    });
    push(id, people, s.fullName);
    return reply({ ok: true, id, count: people.length });
  } catch (e) {
    if (missing(e as { code?: string })) return notReady();
    console.error('team_message_failed', (e as { code?: string }).code);
    return reply({ message: 'The message could not be sent. Please retry.' }, 503);
  }
}
