import { assignments } from '../admin/leadership';
import { getSupabaseAdmin } from '../supabase/server';
import { coverage } from './automation';
import { phase, alertText, assistanceText, type Row } from './model';
import { sample } from './store';
import { withTracking } from './persistence';
import { syncRoster } from './roster';
import webpush from 'web-push';

export function notices(rows: Row[], now: number, allowed?: Set<string>) {
  const assigned = (lead: Row, row: Row) => !allowed ||
    allowed.has(lead.person + ':' + row.team + ':' + row.person);
  const tasks: { person: string; text: string; id: string }[] = [];
  for (const r of rows) {
    if (r.monitor === 'Break overdue') {
      for (const lead of rows.filter(l => l.team === r.team && assigned(l, r) && l.person !== r.person &&
          l.duty === 'On duty' && (l.role === 'Supervisor' || (l.role === 'Zone captain' && r.role === 'Volunteer'))))
        tasks.push({person:lead.person, id:r.id + ':break:' + r.dutyAt + ':' + lead.person,
          text:'A break return needs confirmation. Review Live Floor.'});
    }
    if (r.monitor && r.last?.fix && r.consent !== false && r.duty === 'On duty') {
      const id = r.id + ':zone:' + (r.last.outsideSince ?? r.last.fix.captured);
      if (r.monitor === 'Outside' || (r.monitor === 'Stale' && r.stream))
        tasks.push({ person: r.person, id: id + r.monitor, text: r.monitor === 'Stale'
          ? 'Location updates paused. Open your shift to resume or stop sharing.'
          : 'You appear outside your assigned area. Please check with your lead.' });
      // Every lead of the team is alerted, on duty or not (on break or checked out of their
      // own shift). Captains still only for the volunteers assigned to them.
      const leads = rows.filter(l => l.team === r.team && assigned(l, r) && l.person !== r.person && l.role !== 'Volunteer');
      if ((r.monitor === 'Captain review' || r.monitor === 'Supervisor review') && r.role !== 'Supervisor') {
        const captains = leads.filter(l => l.role === 'Zone captain');
        // Captain review goes to the captains; supervisors join when no captain is on duty,
        // as they did before off-duty leads were included.
        const toCaptains = r.monitor === 'Captain review' && r.role === 'Volunteer' && captains.length > 0;
        const withSupervisors = !toCaptains || !captains.some(l => l.duty === 'On duty');
        const people = new Set([
          ...(toCaptains ? captains : []),
          ...(withSupervisors ? leads.filter(l => l.role === 'Supervisor') : []),
        ].map(l => l.person));
        for (const person of people)
          tasks.push({ person, id: id + ':' + person, text: 'Repeated readings outside an assigned zone. Review Live Floor.' });
      }
    }
    const c = r.pending;
    if (!c || r.duty === 'Break' || r.duty === 'Checked out' || r.end <= now) continue;
    const stage = phase(c, now);
    if (stage === 4 || c.inPerson) {
      for (const lead of rows)
        if (
          lead.team === r.team && assigned(lead, r) &&
          // On break or checked out, a lead still hears about escalations in their team.
          lead.end > now &&
          lead.role !== 'Volunteer' &&
          lead.person !== r.person &&
          (r.role === 'Volunteer' || (r.role === 'Zone captain' && lead.role === 'Supervisor'))
        ) {
          tasks.push({
            person: lead.person,
            id: c.id + (stage === 4 ? ':escalate:' : ':assist:') + lead.person,
            text: stage === 4 ? alertText[4] : assistanceText,
          });
        }
    }
    if (stage < 4 && r.consent !== false) {
      tasks.push({
        person: r.person,
        id: c.id + ':' + stage,
        text: alertText[stage],
      });
    }
  }
  return tasks;
}
export async function deliver(
  task: ReturnType<typeof notices>[number],
  destination?: '/leadership?view=alerts' | '/leadership?tab=checks' | '/admin/alerts' | '/portal/alerts' | '/portal' | '/leadership' | '/leadership?view=messages' | '/leadership?tab=map' | '/admin/floor?tab=map',
) {
  const env = process.env,
    path = destination ?? (task.person.startsWith('a:') ? '/leadership?tab=checks' : '/portal');
  const scope = { view: 'device' as const, key: task.person, sent: ['tg' + task.id, 'push' + task.id] };
  // Reserve delivery before contacting providers. A retried transaction never sends twice.
  const { tm, sub } = await withTracking(scope, (store) => {
    // Incident notices need an explicit opt-in. Other destinations follow the linked channels.
    const allowed = (destination !== '/admin/alerts' && destination !== '/leadership?view=alerts') || !!store.get('incident-opt-in', task.person);
    const tm =
      allowed &&
      env.TRACKING_BOT_TOKEN &&
      env.TRACKING_APP_URL?.startsWith('https://') &&
      !store.get('sent', 'tg' + task.id) &&
      store.get<string>('telegram', task.person);
    const sub =
      allowed &&
      env.TRACKING_VAPID_PUBLIC &&
      env.TRACKING_VAPID_PRIVATE &&
      env.TRACKING_VAPID_SUBJECT &&
      !store.get('sent', 'push' + task.id) &&
      store.get<webpush.PushSubscription>('push', task.person);
    if (tm) store.put('sent', 'tg' + task.id, true);
    if (sub) store.put('sent', 'push' + task.id, true);
    return { tm, sub };
  });
  async function once(channel: string, send: () => Promise<void>) {
    try {
      await send();
    } catch {
      await withTracking(scope, (store) => store.remove('sent', channel + task.id));
    }
  }
  if (tm && env.TRACKING_BOT_TOKEN && env.TRACKING_APP_URL?.startsWith('https://'))
    await once('tg', async () => {
      const r = await fetch('https://api.telegram.org/bot' + env.TRACKING_BOT_TOKEN + '/sendMessage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(7500),
        body: JSON.stringify({ chat_id: tm, text: task.text + ' ' + env.TRACKING_APP_URL + path }),
      });
      if (!r.ok) throw Error('Telegram delivery failed');
    });
  if (sub && env.TRACKING_VAPID_PUBLIC && env.TRACKING_VAPID_PRIVATE && env.TRACKING_VAPID_SUBJECT)
    await once('push', async () => {
      try {
        await webpush.sendNotification(sub, JSON.stringify({ text: task.text, path }), {
          TTL: 120,
          timeout: 7500,
          vapidDetails: {
            subject: env.TRACKING_VAPID_SUBJECT!,
            publicKey: env.TRACKING_VAPID_PUBLIC!,
            privateKey: env.TRACKING_VAPID_PRIVATE!,
          },
        });
      } catch (err) {
        if ([404, 410].includes((err as { statusCode: number }).statusCode))
          await withTracking(scope, (store) => {
            if (store.get<webpush.PushSubscription>('push', task.person)?.endpoint === sub.endpoint)
              store.remove('push', task.person);
          });
        else throw err;
      }
    });
}
let running = false;
export async function runChecks() {
  if (running || sample || process.env.TRACKING_MODE !== 'live') return;
  running = true;
  try {
    const now = Date.now();
    const allowed = new Set<string>();
    for (const a of await assignments(getSupabaseAdmin(), null)) {
      const key = 'a:' + a.admin_id + ':' + a.team_id + ':';
      allowed.add(key + 'v:' + a.registration_id);
      if (a.captain_id) allowed.add(key + 'a:' + a.captain_id);
    }
    const tasks = await withTracking({ view: 'board', prune: true }, async (store) => {
      await syncRoster(store, now, true);
      return store.transaction(() => {
        const rows = store.tick(now);
        const result = notices(rows, now, allowed);
        const targets = Object.fromEntries([...new Set(rows.map(r => r.team))].map(team =>
          [team, store.get<number>('config', 'target:' + team)]));
        for (const group of coverage(rows, targets, now, store.settings())) {
          if (!group.gap && group.captain) continue;
          for (const lead of rows.filter(r => r.team === group.team && r.role === 'Supervisor' && rows.some(v => allowed.has(r.person + ':' + r.team + ':' + v.person)) && r.duty === 'On duty')) {
            result.push({ person: lead.person, id: lead.id + ':staff:' + (group.gap ? 'gap' : 'captain'),
              text: group.gap ? 'Staffing below target. Review Live Floor.' : 'No zone captain on duty. Review Live Floor.' });
          }
        }
        return result;
      });
    });
    for (let i = 0; i < tasks.length; i += 10)
      await Promise.all(tasks.slice(i, i + 10).map((task) => deliver(task)));
  } finally {
    running = false;
  }
}
