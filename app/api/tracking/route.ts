import { issueCode } from '@/app/lib/tracking/mobile';
import { floorIssues } from '@/app/lib/tracking/automation';
import { alertKey, needsAttention } from '@/app/lib/tracking/model';
import { venueName, teamCenter } from '@/app/lib/tracking/venue';
import { zoneAction, zoneActions, type ZoneNotice } from '@/app/lib/tracking/zone-actions';
import { activeSpaces, sendZoneNotices, zoneHistory } from '@/app/lib/tracking/zone-notify';
import { offPosting, proposalKind, reviewQueue, reviewStep, visibleZone, zoneState, type ZoneActor } from '@/app/lib/tracking/zones';
import type { ZoneChange, StaffingSample } from '@/app/lib/tracking/model';
import { participantPoint, foregroundInterval } from '@/app/lib/tracking/venue';
import { NextRequest, NextResponse, after } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { access } from '@/app/lib/tracking/access';
import { refreshRoster, withTracking } from '@/app/lib/tracking/persistence';
import { sample, enabled } from '@/app/lib/tracking/store';
import { syncRoster } from '@/app/lib/tracking/roster';
import {
  canRequest,
  type Check,
  type Member,
  type Zone,
  minute,
  visibleTo,
  complete,
} from '@/app/lib/tracking/model';

export const runtime = 'nodejs';
const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const fix = point.extend({
  accuracy: z.number().positive().max(100000),
  captured: z.number().int().positive(),
});
const minutes = z.number().int().positive().max(1440);
const settings = z
  .object({
    interval: minutes.min(30),
    first: minutes,
    second: minutes,
    deadline: minutes,
    escalation: minutes,
    accuracy: minutes.max(500),
    retention: minutes.max(90),
    breakLimit: minutes.default(60),
    moving: minutes.min(10).max(300).default(30),
    stationary: minutes.max(600).default(120),
    stale: minutes.max(60).default(5),
    grace: minutes.default(3), captain: minutes.default(10), supervisor: minutes.default(20),
  })
  .refine(
    (s) =>
      s.moving <= s.stationary && s.stationary < s.stale * 60 &&
      s.grace < s.captain && s.captain < s.supervisor &&
      s.first < s.second && s.second < s.deadline && s.deadline < s.escalation && s.escalation < s.interval,
  );
// Last map-view audit key per viewer in this server process.
const mapAudited = new Map<string, string>();
const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
async function handle(req: NextRequest) {
  const view = req.nextUrl.searchParams.get('view') || 'desk';
  if (!enabled || (sample && view !== 'desk')) return reply({ disabled: true });
  if (!['desk', 'lead', 'portal'].includes(view)) return reply({}, 400);
  if (
    req.method === 'POST' &&
    (!req.headers.get('content-type')?.startsWith('application/json') ||
      req.headers.get('sec-fetch-site') === 'cross-site')
  )
    return reply({}, 403);
  const who = await access(req, view).catch(() => null);
  if (!who) return reply({ message: 'Location access requires an active session and permission.' }, 403);
  const body = req.method === 'POST' ? await req.json().catch(() => null) : {};
  if (!body || typeof body !== 'object') return reply({}, 400);
  try {
    const replay = req.nextUrl.searchParams.get('replay');
    if (replay !== null) {
      if (req.method !== 'GET' || view !== 'desk' || !who.manage || !replay || replay.length>200)
        return reply({},403);
      return await withTracking({view:'replay',key:replay},store=>store.transaction(()=>{
        const member=store.get<Member>('member',replay);
        if(!member || !visibleTo(member,who.person,who.teams,who.captain)) return reply({},404);
        const now=Date.now();
        store.audit(who.person,'route playback',replay);
        const points=store.playback(replay,now);
        if(sample && !points.length && store.get('consent',replay)!==false && replay.startsWith('sample-')) {
          for(const c of store.all<Check>('check')) if(c.member===replay && c.fix)
            points.push({...c.fix,member:replay,segment:member.start,result:c.result});
          points.sort((a,b)=>a.captured-b.captured);
        }
        return reply({points});
      }));
    }
    const full =
      view === 'desk' && (req.nextUrl.searchParams.get('history') === '1' || body.action === 'review');
    const actor: ZoneActor = { person: who.person, teams: who.teams, captain: who.captain, manage: who.manage };
    const zoneWrite = req.method === 'POST' && view === 'desk' && zoneActions.includes(String(body.action));
    const spaceList = req.method === 'GET' && view === 'desk' && req.nextUrl.searchParams.get('spaces') === '1';
    // Zones can be prepared for any active operational space, before its shifts start.
    const liveSpaces = !sample && (zoneWrite || spaceList) ? await activeSpaces(who.teams) : null;
    const permanent =
      !sample && who.manage && view === 'desk' && req.nextUrl.searchParams.get('history') === '1'
        ? await zoneHistory()
        : null;
    let outbox: ZoneNotice[] = [];
    // Volunteer screens load and save only their own rows, so thousands of phones never
    // collide; captains and supervisors load only their teams. Both get their roster from a
    // separate whole-board refresh, at most 30 s old. Admins and history use the whole board.
    const personal = view === 'portal' && !sample;
    const teamScope =
      sample || full || personal ? null
      : view === 'desk' ? who.teams
      : view === 'lead' && 'alerts' in who ? who.alerts
      : null;
    const partial = personal || !!teamScope;
    const stale = Symbol('stale roster');
    let refreshed = false;
    let audited: string | undefined;
    const scope = personal
      ? ({ view: 'person', key: who.person } as const)
      : teamScope
        ? ({ view: 'teams', key: who.person, teams: teamScope } as const)
        : ({ view: full ? 'history' : 'board', key: who.person } as const);
    const run = () => withTracking(scope, async (store) => {
      outbox = [];
      if (!partial) await syncRoster(store, Date.now(), req.method === 'POST');
      else if (!refreshed && Date.now() - (store.get<number>('sync', 'at') || 0) >= 30000) return stale;
      return store.transaction(() => {
        const now = Date.now(),
          desk = view === 'desk';
        const assigned = (m: Member) => !('assigned' in who) || !who.assigned ||
          m.person === who.person || who.assigned.has(m.team + ':' + m.person);
        const visible = (m: Member) => assigned(m) && visibleTo(m, who.person, who.teams, who.captain);
        const active = store.tick(now, !partial);
        const rows = active.filter(visible);
        const targets = desk ? Object.fromEntries([...new Set(rows.map(r => r.team))].map(team =>
          [team, store.get<number>('config', 'target:' + team)])) : {};
        if (desk && req.method === 'GET' && req.nextUrl.searchParams.get('summary') === '1')
          return reply({ issues: floorIssues(rows, targets, now, store.settings(), who.teams === null) });
        const teamRows =
          view === 'lead' && 'alerts' in who
            ? active.filter(
                (m) =>
                  m.person !== who.person && assigned(m) &&
                  visibleTo(m, who.person, who.alerts === null ? null : who.alerts || [], who.captain),
              )
            : [];
        const alerts = teamRows.filter((m) => m.status === 'Escalated').length;
        const assistance = teamRows.filter((m) => m.pending?.inPerson).length;
        const m = rows.find((r) => r.id === body.id);
        const action = body.action;
        if (req.method === 'POST') {
          const denied = () => reply({ message: 'Action unavailable for this shift or account.' }, 403);

          if (action === 'registerDemo' && sample && desk && who.manage) {
            if (active.some((r) => r.team === 'aicc-practice'))
              return reply({ message: 'The rehearsal shift is already active.' }, 409);
            const names = z.array(z.string().trim().min(2).max(40)).length(3).parse(body.names);
            const team = 'aicc-practice';
            if (!store.get('zone', team))
              store.put('zone', team, {
                id: team,
                team,
                name: 'AICC rehearsal',
                points: [teamCenter(team)],
                radius: 75,
                color: '#2563eb',
              });
            (['Volunteer', 'Zone captain', 'Supervisor'] as const).forEach((role, i) => {
              const person = 'rehearsal-' + now + '-' + (i + 5);
              const member: Member = {
                person,
                role,
                id: person,
                team,
                space: 'AICC rehearsal',
                name: names[i],
                code: 'SIM-' + (101 + i),
                venue: venueName,
                sector: 'Protocol',
                shift: 'Practice shift',
                start: now,
                end: now + 8 * 3600000,
                duty: 'On duty',
              };
              store.put('member', member.id, member);
              store.create(member, 'Initial', now);
            });
            store.audit(who.person, action, team);
            return reply({ message: 'Three simulated registrations ready. Start with My checks.' });
          }
          if (desk && action === 'seen') {
            store.put('seen', who.person, rows.filter(needsAttention).map(alertKey));
            return reply({ ok: true, message: 'Alerts marked as read.' });
          }
          if (desk && action === 'presets') {
            const value = z
              .array(
                z.partialRecord(
                  z.enum(['name', 'space', 'sector', 'role', 'venue', 'shift', 'status']),
                  z.string().max(200),
                ),
              )
              .max(12)
              .parse(body.presets);
            store.put('presets', who.person, value);
            return reply({ ok: true });
          }
          if (desk && (action === 'verifyPhysical' || action === 'raiseCheck')) {
            if (
              !m ||
              m.person === who.person ||
              (!who.manage && !(who.teams?.includes(m.team) && who.request))
            )
              return denied();
            const c = m.pending;
            if (!c || c.id !== body.check)
              return reply({ message: 'The check changed. Refresh before reviewing.' }, 409);
            const verified = action === 'verifyPhysical';
            if (!verified && (c.raisedAt || now >= c.escalate))
              return reply({ message: 'Already escalated.' }, 409);
            if (verified)
              store.save({
                ...c,
                result: 'Verified in person',
                received: now,
                inPerson: false,
                fix: undefined,
              });
            else store.save({ ...c, raisedAt: now });
            const note = verified ? 'Verified in person' : 'Escalated by team lead or desk';
            store.put('review', c.id, { note, by: who.person, at: now });
            store.audit(who.person, action, c.id);
            return reply({ message: note + '. Attendance unchanged.' });
          }
          if (action === 'request' && who.request) {
            const targets = rows.filter(
              (r) =>
                Array.isArray(body.ids) &&
                body.ids.includes(r.id) &&
                r.duty !== 'Break' &&
                r.consent !== false,
            );
            if (!targets.length || targets.length !== body.ids.length) return denied();
            let count = 0;
            for (const r of targets) {
              if (!canRequest(r, now)) continue;
              store.create(r, 'Manual', now);
              count++;
            }
            store.audit(who.person, action, targets.map((r) => r.id).join(','));
            return reply({
              message:
                (count === 1 ? 'One new request.' : count + ' new requests.') +
                ' Existing open checks keep their deadlines.',
            });
          }
          if (action === 'review' && who.manage) {
            const check = store.get<Check>('check', z.string().parse(body.check));
            if (!check || !store.get<Member>('member', check.member)) return denied();
            const note = z.string().trim().min(3).max(300).parse(body.note);
            store.put('review', check.id, { note, at: now, by: who.person });
            store.audit(who.person, 'review', check.id);
            return reply({ message: 'Review saved. Attendance unchanged.' });
          }
          if (action === 'target' && desk && who.manage) {
            const team = z.string().min(1).max(128).parse(body.team);
            if (!rows.some(r => r.team === team)) return denied();
            const required = z.number().int().min(0).max(100000).nullable().parse(body.required);
            if (required === null) store.remove('config', 'target:' + team);
            else store.put('config', 'target:' + team, required);
            store.audit(who.person, action, team);
            return reply({ message: 'Staffing target saved.' });
          }
          if (action === 'settings' && who.manage)
            store.put('config', 'settings', settings.parse(body.settings));
          else if (zoneWrite) {
            const spaces =
              liveSpaces ??
              [...new Map(store.members().map((r) => [r.team, r.space]))]
                .filter(([id]) => !who.teams || who.teams.includes(id))
                .map(([id, name]) => ({ id, name }));
            const result = zoneAction(store, actor, action, body, now, new Set(spaces.map((x) => x.id)));
            outbox = result.notices;
            return reply(result.body, result.status);
          } else if (
            action === 'duty' &&
            m &&
            (who.manage || (m.person === who.person && body.duty === 'Checked out'))
          ) {
            const duty = z
              .enum(['On duty', 'Break', 'Authorized movement', 'Reassigned', 'Checked out'])
              .parse(body.duty);
            const original = store.get<Member>('member', m.id)!;
            store.setDuty(original, duty, now);
            if (m.duty === 'Break' && duty === 'On duty') store.create(m, 'Manual', now);
          } else if (action === 'export' && who.exportable) {
            store.audit(who.person, 'export', 'compliance');
            return reply({ ok: true });
          } else if (action === 'unlink' && !sample) {
            store.remove('telegram', who.person);
            store.remove('push', who.person);
          } else if (
            action === 'pair' &&
            !sample &&
            process.env.TRACKING_BOT_NAME &&
            process.env.TRACKING_BOT_TOKEN &&
            process.env.TRACKING_WEBHOOK_SECRET
          ) {
            const code = randomUUID();
            store.put('pair', code, { person: who.person, expires: now + 10 * minute });
            return reply({ url: 'https://t.me/' + process.env.TRACKING_BOT_NAME + '?start=' + code });
          } else if (action === 'push' && !sample && process.env.TRACKING_VAPID_PUBLIC) {
            const sub = z
              .object({
                endpoint: z
                  .string()
                  .max(2048)
                  .regex(
                    /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]*push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//,
                  ),
                keys: z.object({ auth: z.string().max(160), p256dh: z.string().max(200) }),
              })
              .parse(body.subscription);
            store.put('push', who.person, sub);
          } else if (m && (sample || m.person === who.person)) {
            if (action === 'mobileCode' && !sample && process.env.TRACKING_MOBILE === 'enabled' &&
                m.person === who.person && m.duty !== 'Break' && !m.stream) {
              return reply(issueCode(store, m, now, body.replay === true));
            } else if (action === 'withdraw') {
              store.put('consent', m.id, false);
              store.put('stream','hidden:'+m.id,now);
              store.stopSharing(m.id);
            } else if (action === 'stream') {
              if (body.on === true && (!m.consent || m.duty === 'Break')) return denied();
              if (body.on === true && m.background) return denied();
              store.stopSharing(m.id);
              if (body.on === true) store.put('stream', m.id, true);
            } else if (action === 'decline') {
              if (!m.pending || m.pending.id !== body.check)
                return reply({ message: 'This request is no longer active.' }, 409);
              store.stopSharing(m.id);
              const inPerson = body.inPerson === true || m.pending.inPerson;
              store.save({
                ...m.pending,
                inPerson,
                result: body.denied ? 'Denied' : 'Unavailable',
                received: now,
              });
              store.audit(who.person, inPerson ? 'in-person requested' : 'gps unavailable', m.pending.id);
              return reply({
                message: inPerson
                  ? 'In-person check requested. Contact your lead to arrange it.'
                  : 'GPS unavailable.',
              });
            } else if (action === 'share') {
              const stream = body.foreground === true;
              if (m.background && (stream || body.shiftSharing === true)) return denied();
              const starting = body.shiftSharing === true && body.consent === true;
              if (
                m.duty === 'Break' ||
                (stream && (!m.consent || (!m.stream && !starting))) ||
                (!stream && body.consent !== true)
              )
                return denied();
              if (stream && (!starting || m.stream) && m.last?.received && now - m.last.received < foregroundInterval - 1000)
                return reply({}, 429);
              if (!stream && (!m.pending || m.pending.id !== body.check))
                return reply({ message: 'Check already completed or expired. Refresh and try again.' }, 409);
              const reading = sample
                ? { ...participantPoint(m.person, m.team), accuracy: 12, captured: now }
                : fix.parse(body.fix);
              if (
                reading.captured < m.start ||
                (!stream && reading.captured < m.pending!.due) ||
                reading.captured >= m.end ||
                reading.captured > now + 5000 ||
                reading.captured < now - 5 * minute
              )
                return reply({ message: 'Please capture a fresh position.' }, 409);
              if (starting) {
                if (store.get('stream','mobile:'+m.id)) store.stopSharing(m.id);
                store.put('stream', m.id, true);
                if(body.replay === true) {
                  store.put('stream','replay:'+m.id,reading.captured);
                  store.audit(who.person,'route playback consent',m.id);
                } else store.remove('stream','replay:'+m.id);
              }
              const c = stream ? store.create(m, 'Foreground', reading.captured) : m.pending!;
              if (stream && m.pending?.kind === 'Scheduled' && !m.pending.inPerson &&
                  reading.captured >= m.pending.due) store.record(m, m.pending, reading, now);
              const result = store.record(m, c, reading, now);
              if (m.consent !== true) store.put('consent', m.id, true);
              // Routine live readings are counted on the person's record (stats.readings), not
              // audited one by one: at thousands of volunteers that was millions of rows a day.
              if (starting || !stream) store.audit(who.person, starting ? 'shift sharing consent' : 'consented check', m.id);
              return reply({
                message:
                  result.result === 'Uncertain'
                    ? 'Accuracy is uncertain. Please retry outdoors if safe.'
                    : 'Location received · ' + result.result,
              });
            } else return denied();
          } else return denied();
          store.audit(
            who.person,
            action + (action === 'duty' ? ':' + body.duty : ''),
            String(body.id || body.zoneId || 'desk'),
          );
          return reply({ ok: true });
        }
        if (spaceList)
          return reply({
            spaces:
              liveSpaces ??
              [...new Map(store.members().map((r) => [r.team, r.space]))]
                .filter(([id]) => !who.teams || who.teams.includes(id))
                .map(([id, name]) => ({ id, name })),
            propose: proposalKind(actor),
          });
        const history = desk && req.nextUrl.searchParams.get('history') === '1';
        const members = store.members().filter(visible);
        const byId = new Map(members.map((r) => [r.id, r]));
        const reviews =
          history && who.manage
            ? new Map(store.entries<{ note: string }>('review').map(([key, value]) => [key, value.note]))
            : new Map<string, string>();
        const events = history
          ? store
              .all<Check>('check')
              .filter((c) => byId.has(c.member) && c.kind !== 'Foreground')
              .map((c) => {
                const r = byId.get(c.member)!;
                return {
                  ...c,
                  team:r.team, start:r.start, end:r.end,
                  stats: r.stats,
                  checkedIn: r.checkedIn,
                  stopped: r.duty === 'Checked out' ? r.dutyAt : undefined,
                  ended: r.end <= now || r.duty === 'Checked out',
                  review: reviews.get(c.id),
                  accuracy: c.fix?.accuracy,
                  fix: undefined,
                  name: r.name,
                  code: r.code,
                  space: r.space,
                  role: r.role,
                  shift: r.shift,
                };
              })
              .sort((a, b) => b.due - a.due)
          : [];
        if (desk) {
          const scope = who.teams?.join(',') ?? 'all';
          if (history) store.audit(who.person, 'history', scope);
          else {
            // Map views refresh every few seconds: record each viewer and scope once per 5 minutes.
            const key = 'map:' + who.person + ':' + scope + ':' + Math.floor(now / (5 * minute));
            if (mapAudited.get(who.person) !== key) {
              store.put('audit', key, { actor: who.person, action: 'map', scope, at: now });
              audited = key; // remembered only once the save succeeds
            }
          }
        }
        const allZones = store.all<Zone>('zone');
        const zones = desk
          ? allZones
              .filter((z) => visibleZone(actor, z, now))
              .map((z) => ({
                ...z,
                state: zoneState(z, now),
                step: reviewStep(actor, z, now) ?? undefined,
                mine: z.proposer === who.person || undefined,
              }))
          : [];
        // Captains see an amber indicator for volunteers away from their posting. It never
        // changes a verdict, an escalation, attendance or a performance score.
        if (desk && who.captain)
          for (const r of rows)
            if (r.role === 'Volunteer' && r.last?.fix && offPosting(r.last.fix, allZones, r.team, who.person, now))
              r.posting = 'Off posting';
        const captainOf = 'captainOf' in who ? who.captainOf : null;
        if (desk && captainOf)
          for (const r of rows)
            if (r.role === 'Volunteer') r.captain = captainOf.get(r.team + ':' + r.person.slice(2));
        return reply({
          now,
          alerts,
          assistance,
          self: desk ? who.person : undefined,
          scoped: desk && who.teams !== null,
          lead: desk && who.teams !== null ? (who.captain ? 'captain' : 'supervisor') : undefined,
          seen: desk ? store.get('seen', who.person) : undefined,
          presets: desk ? store.get('presets', who.person) : undefined,
          rows,
          zones,
          history: events,
          staffing: history && who.teams === null ? store.all<StaffingSample>('staffing').filter(g=>
            (!who.teams || who.teams.includes(g.team)) && g.at >= now-store.settings().retention*86400000)
            .sort((a,b)=>a.at-b.at) : undefined,
          zoneChanges:
            history && who.manage
              ? (permanent ?? store.all<ZoneChange>('zoneChange').sort((a, b) => b.at - a.at))
              : undefined,
          propose: desk ? proposalKind(actor) : undefined,
          zoneReviews: desk ? reviewQueue(actor, allZones, now).length : undefined,
          targets: desk ? targets : undefined,
          mobileEnabled: !desk && !sample && process.env.TRACKING_MOBILE === 'enabled',
          settings: store.settings(),
          sample,
          manage: who.manage,
          request: who.request,
          exportable: who.exportable,
          telegram:
            !sample && process.env.TRACKING_BOT_TOKEN && process.env.TRACKING_WEBHOOK_SECRET
              ? process.env.TRACKING_BOT_NAME
              : undefined,
          linked: !!store.get('telegram', who.person),
          pushKey:
            !sample && process.env.TRACKING_VAPID_PRIVATE ? process.env.TRACKING_VAPID_PUBLIC : undefined,
        });
      });
    });
    let result = await run();
    if (result === stale) {
      await refreshRoster();
      refreshed = true;
      result = await run();
    }
    if (result === stale) throw Error('Roster unavailable');
    const response = result;
    if (audited) mapAudited.set(who.person, audited);
    if (outbox.length && !sample && response.status === 200) {
      const notices = outbox;
      // Send after the response so a slow provider never delays the desk.
      try {
        after(() => sendZoneNotices(notices, who.person));
      } catch {
        await sendZoneNotices(notices, who.person);
      }
    }
    return response;
  } catch (err) {
    if (err instanceof z.ZodError)
      return reply({ message: 'Check the boundaries, values and timing order.' }, 400);
    if (err instanceof Error && err.message === 'Expired or duplicate reading')
      return reply({ message: err.message }, 409);
    return reply({ message: 'Tracking temporarily unavailable. Please retry.' }, 503);
  }
}
export const GET = handle;
export const POST = handle;
