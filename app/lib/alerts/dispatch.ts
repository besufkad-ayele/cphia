import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { hasFeature } from '@/app/lib/admin/permissions';
import { assignments, assignmentIndex } from '../admin/leadership';
import { isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { withTracking } from '@/app/lib/tracking/persistence';
import { deliver } from '@/app/lib/tracking/notify';
import { drillTick } from '@/app/lib/drills/server';
import { overdue, canWork, reporterNotice, type Incident, type Actor, type Role } from './model';

export function deliveryEnabled() {
  return (
    process.env.ALERT_CENTER === 'live' &&
    process.env.TRACKING_MODE === 'live' &&
    process.env.ALERT_NOTIFICATIONS === 'live'
  );
}
export async function preferences(person: string, enabled?: boolean) {
  if (!deliveryEnabled()) return;
  return withTracking({ view: 'device', key: person }, (store) => {
    const connected = !!(store.get('push', person) || store.get('telegram', person));
    if (enabled === true && connected) store.put('incident-opt-in', person, person);
    if (enabled === false) store.remove('incident-opt-in', person);
    return { connected, enabled: !!store.get('incident-opt-in', person) };
  });
}
let running = false;
// Recheck role, responsibility and current team scope before each batch.
// No reporter or incident details are sent to linked devices.
export async function dispatchAlerts() {
  if (running || !deliveryEnabled()) return;
  running = true;
  try {
    const db = getSupabaseAdmin();
    await tellReporters(db, Date.now());
    await drillTick(db, Date.now());
    const people = await withTracking({ view: 'subscribers' }, (store) =>
      store.all<string>('incident-opt-in'),
    );
    if (!people.length) return;
    const pending: Incident[] = [];
    for (let offset = 0; ; offset += 200) {
      const { data, error } = await db
        .from('alert_incidents')
        .select('record')
        .in('record->>status', ['Submitted', 'Resolved'])
        .order('id')
        .range(offset, offset + 199);
      if (error) throw error;
      pending.push(...(data ?? []).map((row) => row.record as Incident));
      if (!data || data.length < 200) break;
    }
    if (!pending.length) return;
    for (const person of people) {
      const id = person.slice(2);
      const { data: a, error } = await db
        .from('admins')
        .select('role,role_key,permissions,alert_responders(responsibility)')
        .eq('id', id)
        .eq('status', 'active')
        .maybeSingle();
      if (error || !a || !hasFeature(a, 'alerts')) continue;
      const duty = (Array.isArray(a.alert_responders) ? a.alert_responders[0] : a.alert_responders)
        ?.responsibility as Role | undefined;
      const session = { id, role: a.role, roleKey: a.role_key || a.role };
      const role =
        duty ??
        (a.role === 'super_admin'
          ? 'Super admin'
          : isTeamScopedLead(session)
            ? session.roleKey.includes('captain')
              ? 'Zone captain'
              : 'Supervisor'
            : a.permissions?.includes('alerts.manage')
              ? 'Admin'
              : null);
      if (!role) continue;
      const rows = isTeamScopedLead(session) ? await assignments(db, { admin_id: id }) : [];
      const teams = new Set(rows.map(r => r.team_id));
      const actor: Actor = {
        id: person,
        name: '',
        role,
        assigned: isTeamScopedLead(session) ? assignmentIndex(rows) : undefined,
        areas: pending.filter((i) => teams.has(i.area.id)).map((i) => i.area),
      };
      for (const i of pending) {
        if (
          i.status === 'Resolved' &&
          (!overdue(i, Date.now()) || !['Admin', 'Super admin', 'Incident manager'].includes(actor.role))
        )
          continue;
        if (!canWork(i, actor, Date.now())) continue;
        await deliver(
          {
            person,
            id: 'incident:' + i.id + ':' + i.status + ':' + i.cycle + ':' + person,
            text: 'A new update needs your attention. Open the Alert Center.',
          },
          isTeamScopedLead(session) ? '/leadership?view=alerts' : '/admin/alerts',
        );
      }
    }
  } finally {
    running = false;
  }
}

async function tellReporters(db: ReturnType<typeof getSupabaseAdmin>, now: number) {
  for (let offset = 0; ; offset += 200) {
    const { data, error } = await db
      .from('alert_incidents')
      .select('record')
      .in('record->>status', ['Acknowledged', 'Responding', 'Resolved'])
      .order('id')
      .range(offset, offset + 199);
    if (error) throw error;
    for (const row of data ?? []) {
      const task = reporterNotice(row.record as Incident, now);
      if (task) await deliver(task, task.person.startsWith('v:') ? '/portal/alerts' : '/admin/alerts');
    }
    if (!data || data.length < 200) break;
  }
}
