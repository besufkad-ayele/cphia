import { acceptsJson, limitedBody } from '../request-body';
import { timingRows } from '../tracking/history';
import { preferences } from './dispatch';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { requireFeature } from '@/app/lib/admin/guard';
import { assignments, assignmentIndex } from '../admin/leadership';
import { isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { verifyPortalSession, portalUnauthorized } from '@/app/lib/portal/session';
import { shiftTime } from '@/app/lib/tracking/model';
import {
  coordinate,
  prepare,
  visiblePosition,
  type Coordination,
  alertSummary,
  photoSchema,
  create,
  present,
  change,
  configSchema,
  defaultSettings,
  management,
  isLead,
  type Actor,
  type Board,
  type View,
  type Incident,
  type Contact,
  type Settings,
  type Role,
} from './model';
const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const denied = () => reply({ message: 'This action is unavailable.' }, 403);
function read<T>(result: { data: T; error: unknown }) {
  if (result.error) throw result.error;
  return result.data;
}
async function context(request: NextRequest, desk: boolean, now: number) {
  const db = getSupabaseAdmin();
  let actor: Actor,
    scope: string[] | null = null;
  const responders = async () =>
    (
      read(
        await db
          .from('alert_responders')
          .select('admin_id,responsibility,critical_closer,admins!inner(full_name,status,permissions,role)')
          .eq('admins.status', 'active')
          .order('admin_id'),
      ) ?? []
    ).filter((r) => {
      const a = Array.isArray(r.admins) ? r.admins[0] : r.admins;
      return (
        a?.role === 'super_admin' ||
        a?.permissions?.some((p: string) => p === 'alerts' || p.startsWith('alerts.'))
      );
    });
  let designated: Awaited<ReturnType<typeof responders>>;
  if (desk) {
    const gate = await requireFeature(request, 'alerts');
    if (!gate.ok) return gate.error;
    const s = gate.session;
    designated = await responders();
    const duty = designated.find((r) => r.admin_id === s.id)?.responsibility as Role | undefined;
    const role =
      duty ??
      (s.role === 'super_admin'
        ? 'Super admin'
        : isTeamScopedLead(s)
          ? s.roleKey.includes('captain')
            ? 'Zone captain'
            : 'Supervisor'
          : s.permissions.includes('alerts.manage')
            ? 'Admin'
            : null);
    if (!role) return denied();
    actor = {
      id: 'a:' + s.id,
      name: s.fullName,
      role,
      areas: [],
      criticalCloser: designated.some((r) => r.admin_id === s.id && r.critical_closer),
    };
    if (isTeamScopedLead(s)) {
      const rows = await assignments(db, { admin_id: s.id });
      actor.assigned = assignmentIndex(rows);
      scope = duty ? [] : [...new Set(rows.map(r => r.team_id))];
    } else if (duty) scope = [];
  } else {
    const s = await verifyPortalSession(request);
    if (!s) return portalUnauthorized();
    const person = read(
      await db.from('registrations').select('phone,review_status').eq('id', s.registrationUuid).maybeSingle(),
    );
    if (person?.review_status !== 'approved') return denied();
    designated = await responders();
    scope = (
      read(await db.from('ops_team_members').select('team_id').eq('registration_id', s.registrationUuid)) ??
      []
    ).map((r) => r.team_id);
    actor = {
      id: 'v:' + s.registrationUuid,
      name: s.fullName,
      code: s.registrationId,
      phone: person.phone,
      role: 'Volunteer',
      areas: [],
    };
  }
  const contacts: Contact[] = designated.map((r) => ({
    id: 'a:' + r.admin_id,
    role: r.responsibility as Role,
    criticalCloser: r.critical_closer,
    name: (Array.isArray(r.admins) ? r.admins[0] : r.admins)?.full_name || r.responsibility,
  }));
  if (scope === null || scope.length) {
    let tq = db
      .from('ops_teams')
      .select(
        'id,name,cohort_id,supervisor_admin_id,co_supervisor_admin_id,ops_team_leads(admin_id),ops_cohorts(code)',
      )
      .eq('status', 'active');
    if (scope) tq = tq.in('id', scope);
    const teams = read(await tq) ?? [];
    const date = (ms: number) => new Date(ms + 10800000).toISOString().slice(0, 10);
    const shifts = teams.length
      ? (read(
          await db
            .from('ops_shifts')
            .select('id,name,team_id,shift_date,start_time,end_time')
            .in(
              'team_id',
              teams.map((t) => t.id),
            )
            .in('shift_date', [date(now), date(now - 86400000)])
            .neq('sheet_status', 'verified'),
        ) ?? [])
      : [];
    const eligible = actor.role === 'Volunteer'
      ? new Set((await assignments(db, { registration_id: actor.id.slice(2) })).map(r => r.team_id + ':' + r.admin_id))
      : null;
    function assigned(t: (typeof teams)[number]): string[] {
      return [
        t.supervisor_admin_id,
        t.co_supervisor_admin_id,
        ...(t.ops_team_leads ?? []).map((l: { admin_id: string }) => l.admin_id),
      ].filter(id => !!id && (!eligible || eligible.has(t.id + ':' + id)));
    }
    const ids = [...new Set(teams.flatMap(assigned))];
    const leads = new Map<string, string>();
    // Volunteers need to know which of their leads exist; captains, whether a supervisor does.
    if ((actor.role === 'Volunteer' || actor.role === 'Zone captain') && ids.length) {
      const rows =
        read(
          await db.from('admins').select('id,role,role_key,permissions').eq('status', 'active').in('id', ids),
        ) ?? [];
      for (const row of rows) {
        if (
          designated.some((d) => d.admin_id === row.id) ||
          !isTeamScopedLead({ role: row.role, roleKey: row.role_key }) ||
          !row.permissions?.some((p: string) => p === 'alerts' || p.startsWith('alerts.'))
        )
          continue;
        leads.set(row.id, row.role_key.includes('captain') ? 'Zone captain' : 'Supervisor');
      }
    }
    actor.areas = teams.map((t) => {
      const roles = assigned(t).map((id) => leads.get(id));
      const shift = shifts.find((s) => {
        const times = shiftTime(s.shift_date, s.start_time, s.end_time);
        return s.team_id === t.id && times.start <= now && times.end > now;
      });
      const event = Array.isArray(t.ops_cohorts) ? t.ops_cohorts[0] : t.ops_cohorts;
      return {
        id: t.id,
        event: t.cohort_id,
        name: [event?.code, t.name].filter(Boolean).join(' · '),
        active: !!shift,
        shift: shift?.name,
        hasCaptain: roles.includes('Zone captain'),
        hasSupervisor: roles.includes('Supervisor'),
        hasLeads: actor.role !== 'Volunteer' || roles.some(Boolean),
      };
    });
  }
  if (actor.role === 'Volunteer') {
    const cohorts =
      read(
        await db
          .from('ops_cohort_members')
          .select('cohort_id,ops_cohorts(code)')
          .eq('registration_id', actor.id.slice(2))
          .eq('status', 'approved'),
      ) ?? [];
    for (const row of cohorts) {
      const event = Array.isArray(row.ops_cohorts) ? row.ops_cohorts[0] : row.ops_cohorts;
      if (!actor.areas.some((t) => t.event === row.cohort_id))
        actor.areas.push({
          id: 'event:' + row.cohort_id,
          event: row.cohort_id,
          name: event?.code || 'Event desk',
          hasLeads: false,
          active: false,
        });
    }
  }
  const settings: Record<string, Settings> = {};
  const events = [...new Set(actor.areas.map((s) => s.event))];
  const global =
    read(await db.from('alert_settings').select('config').eq('id', 1).maybeSingle())?.config ??
    defaultSettings;
  for (const event of events) settings[event] = global;
  settings.global = global;
  return { actor, contacts, settings };
}
export async function alertsRequest(request: NextRequest, desk: boolean) {
  if (process.env.TRACKING_MODE === 'sample' || process.env.ALERT_CENTER !== 'live')
    return reply({ message: 'Live alerts are disabled. No one has been contacted.' }, 503);
  try {
    const now = Date.now();
    const ctx = await context(request, desk, now);
    if (ctx instanceof NextResponse) return ctx;
    const { actor, settings } = ctx;
    const db = getSupabaseAdmin();
    let b;
    if (request.method === 'POST') {
      if (!acceptsJson(request) || request.nextUrl.searchParams.has('photo')) return denied();
      // Allow the full 400,000-character JPEG plus form fields.
      const payload = await limitedBody(request, 512 * 1024).catch(() => undefined);
      if (payload === null) return reply({ message: 'Alert too large. Reduce the photo size.' }, 413);
      b = await payload?.json().catch(() => null);
      if (!b || typeof b.action !== 'string') return reply({ message: 'Invalid alert request.' }, 400);
    }
    if (b?.expectedActor !== undefined && b.expectedActor !== actor.id) return denied();
    if (b && ['Position', 'Availability', 'Broadcast'].includes(b.action)) {
      const i =
        b.action === 'Position'
          ? read(
              await db
                .from('alert_incidents')
                .select('record')
                .eq('id', z.string().uuid().parse(b.id))
                .maybeSingle(),
            )?.record
          : undefined;
      const row = coordinate(actor, b, now, i);
      const expires =
        row.value.kind === 'position'
          ? now + 45000
          : row.value.kind === 'notice'
            ? row.value.notice.until
            : null;
      read(
        await db
          .from('alert_coordination')
          .upsert({ ...row, expires_at: expires ? new Date(expires).toISOString() : null }),
      );
      return reply({ ok: true });
    }
    const ops: Coordination[] = [];
    if (!request.nextUrl.searchParams.has('photo')) {
      for (let start = 0; ; start += 250) {
        const page =
          read(
            await db
              .from('alert_coordination')
              .select('key,value')
              .order('key')
              .range(start, start + 249),
          ) ?? [];
        ops.push(...page);
        if (page.length < 250) break;
      }
    }
    const { contacts, availability, notices } = prepare(actor, ctx.contacts, ops, now);
    if (b?.action === 'Delivery') {
      if (!desk) return denied();
      const prefs = await preferences(actor.id, z.boolean().parse(b.enabled));
      return prefs ? reply({ ok: true }) : denied();
    }
    if (b?.action === 'Settings') {
      if (actor.role !== 'Super admin') return denied();
      const config = configSchema.parse(b.settings);
      read(await db.from('alert_settings').upsert({ id: 1, config }));
      return reply({ ok: true });
    }
    if (b?.action === 'Send') {
      const area = actor.areas.find((t) => t.id === b.area);
      if (!area) return denied();
      const record = create(b, actor, settings[area.event] ?? defaultSettings, contacts, now);
      const photo = photoSchema.parse(b.photo);
      record.hasPhoto = !!photo;
      const inserted = await db.from('alert_incidents').insert({ id: record.id, record, photo });
      if (inserted.error?.code === '23505') {
        const old = read(await db.from('alert_incidents').select('record,photo').eq('id', record.id).maybeSingle());
        if (!old || old.record.reporter !== actor.id) return denied();
        if (
          old.record.recipient !== record.recipient ||
          old.record.direct !== record.direct ||
          old.record.confidential !== record.confidential ||
          old.record.officer !== record.officer ||
          old.record.category !== record.category ||
          old.record.area.id !== area.id ||
          old.record.details !== record.details ||
          old.record.place !== record.place ||
          old.record.priority !== record.priority ||
          old.record.point?.lat !== record.point?.lat ||
          old.record.point?.lng !== record.point?.lng ||
          old.record.count !== record.count ||
          old.record.skills !== record.skills ||
          old.record.duration !== record.duration ||
          old.record.callback !== record.callback ||
          (old.photo ?? undefined) !== photo
        )
          return reply(
            {
              message: 'An earlier version was already sent. Check your inbox before creating another alert.',
            },
            409,
          );
      } else read(inserted);
      return reply({ ok: true });
    }
    if (b) {
      const id = z.string().uuid().parse(b.id);
      const stored = read(await db.from('alert_incidents').select('record').eq('id', id).maybeSingle());
      if (!stored) return denied();
      const record = change(stored.record, b, actor, contacts, now);
      const updated = read(
        await db
          .from('alert_incidents')
          .update({ record, revision: record.revision })
          .eq('id', id)
          .eq('revision', b.revision)
          .select('id')
          .maybeSingle(),
      );
      return updated
        ? reply({ ok: true })
        : reply({ message: 'Incident changed. Refresh before retrying.' }, 409);
    }
    const attachment = request.nextUrl.searchParams.get('photo');
    if (attachment) {
      const row = read(
        await db
          .from('alert_incidents')
          .select('record,photo')
          .eq('id', z.string().uuid().parse(attachment))
          .maybeSingle(),
      );
      if (!row?.photo || !present(row.record, actor, now)) return denied();
      return new NextResponse(new Uint8Array(Buffer.from(row.photo.split(',')[1], 'base64')), {
        headers: {
          'Cache-Control': 'private, no-store',
          'Content-Type': 'image/jpeg',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
        },
      });
    }
    const items: View[] = [];
    for (let offset = 0; ; offset += 250) {
      let q = db
        .from('alert_incidents')
        .select('record')
        .order('created_at', { ascending: false })
        .order('id');
      if (request.nextUrl.searchParams.has('summary')) q = q.eq('record->>status', 'Submitted');
      if (actor.role === 'Volunteer') q = q.eq('record->>reporter', actor.id);
      else if (actor.role === 'Safeguarding') q = q.eq('record->>officer', actor.id);
      else if (actor.role === 'Medical' || actor.role === 'Security')
        q = q.eq('record->owner->>id', actor.id);
      else {
        q = q.or('record->>confidential.eq.false,record->>reporter.eq."' + actor.id + '"');
        // Leads only ever work alerts from their own teams, so only those rows are read.
        if (isLead(actor.role)) {
          const own = 'record->>reporter.eq."' + actor.id + '"';
          const teams = actor.areas.map((t) => '"' + t.id + '"');
          q = q.or(teams.length ? 'record->area->>id.in.(' + teams.join(',') + '),' + own : own);
        }
      }
      const rows = read(await q.range(offset, offset + 249)) ?? [];
      for (const row of rows) {
        const item = present(row.record as Incident, actor, now);
        if (item) items.push({ ...item, position: visiblePosition(row.record, actor, ops, now) });
      }
      if (rows.length < 250) break;
    }

    if (desk && request.nextUrl.searchParams.has('shiftTiming')) return reply({timings:timingRows(items)});
    if (request.nextUrl.searchParams.has('map'))
      return reply({
        items: items
          .filter((i) => !i.confidential)
          .map(({ id, category, priority, status, point, position, area, created }) => ({
            id,
            category,
            priority,
            status,
            point,
            position,
            area,
            created,
          })),
      });
    if (request.nextUrl.searchParams.has('summary')) return reply({ ...alertSummary(items, !desk), notices });
    return reply({
      actor: { ...actor, assigned: undefined },
      availability,
      notices,
      delivery: desk ? await preferences(actor.id) : undefined,
      contacts: contacts.filter(
        (c) => c.role === 'Safeguarding' || management(actor.role) || actor.role === 'Incident manager',
      ),
      settings,
      items,
      now,
    } satisfies Board);
  } catch (e) {
    if (e instanceof z.ZodError)
      return reply({ message: 'Check required fields and use distinct category names.' }, 400);
    if (
      e instanceof Error &&
      !('code' in e) &&
      /^(Choose |Priority |Outside |Anonymous |Enter |Add |Incident changed|Action unavailable|Check the requested)/.test(
        e.message,
      )
    )
      return reply({ message: e.message }, 400);
    return reply({ message: 'Could not confirm the request. Check your connection and refresh.' }, 503);
  }
}
