import { getSupabaseAdmin } from '../supabase/server';
import { shiftTime, type Member, type Role } from './model';
import { type TrackingStore, sample } from './store';

// Refresh only active team shifts. A failed lookup must not authorize a stale roster.
export async function syncRoster(store: TrackingStore, now: number, force = false) {
  if (sample) {
    store.transaction(() => store.seed(now));
    return;
  }
  if (!force && now - (store.get<number>('sync', 'at') || 0) < 30000) return;
  const db = getSupabaseAdmin();
  const date = (t: number) => new Date(t + 10800000).toISOString().slice(0, 10);
  const shifts = await db
    .from('ops_shifts')
    .select(
      'id,name,team_id,shift_date,start_time,end_time,location,sector,ops_teams!inner(name,sector,status,supervisor_admin_id,co_supervisor_admin_id,ops_team_leads(admin_id),ops_team_members(registration_id)),ops_attendance(registration_id,status,checked_in_at,registrations(first_name,middle_name,last_name,registration_id,review_status))',
    )
    .in('shift_date', [date(now), date(now - 86400000)])
    .neq('sheet_status', 'verified');
  if (shifts.error) throw Error('Shift lookup failed');
  const roster: Member[] = [];
  for (const shift of shifts.data) {
    const times = shiftTime(shift.shift_date, shift.start_time, shift.end_time);
    if (!(times.start <= now && times.end > now)) continue;
    const team = Array.isArray(shift.ops_teams) ? shift.ops_teams[0] : shift.ops_teams;
    if (!team || team.status !== 'active') continue;
    function add(person: string, role: Role, name = '', code = '', checkedIn?: number) {
      roster.push({
        id: shift.id + ':' + person,
        person,
        checkedIn,
        role,
        name,
        code,
        team: shift.team_id,
        space: team.name,
        sector: shift.sector || team.sector,
        shift: shift.name,
        venue: shift.location,
        ...times,
        duty: 'On duty',
      });
    }
    for (const id of [team.supervisor_admin_id, team.co_supervisor_admin_id])
      if (id) add('a:' + id, 'Supervisor');
    for (const x of team.ops_team_leads) add('a:' + x.admin_id, 'Zone captain');
    const members = new Set(team.ops_team_members.map((x: { registration_id: string }) => x.registration_id));
    for (const mark of shift.ops_attendance) {
      const v = Array.isArray(mark.registrations) ? mark.registrations[0] : mark.registrations;
      if (
        v?.review_status === 'approved' &&
        members.has(mark.registration_id) &&
        ['present', 'late'].includes(mark.status)
      ) {
        add(
          'v:' + mark.registration_id,
          'Volunteer',
          [v.first_name, v.middle_name, v.last_name].filter(Boolean).join(' '),
          v.registration_id,
          Date.parse(mark.checked_in_at) || undefined,
        );
      }
    }
  }
  const ids = [...new Set(roster.filter((m) => m.person.startsWith('a:')).map((m) => m.person.slice(2)))];
  if (ids.length) {
    const admins = await db.from('admins').select('id,full_name').eq('status', 'active').in('id', ids);
    if (admins.error) throw Error('Lead lookup failed');
    const names = new Map(admins.data.map((a) => ['a:' + a.id, a.full_name]));
    for (const m of roster) if (m.person.startsWith('a:')) m.name = names.get(m.person) || '';
  }
  store.transaction(() => {
    if ((store.get<number>('sync', 'at') || 0) > now) return;
    const active = new Set<string>();
    for (const m of roster.filter((m) => m.name)) {
      const old = store.get<Member>('member', m.id);
      if (old) { m.duty = old.duty; m.stats = old.stats; m.dutyAt = old.dutyAt; }
      active.add(m.id);
      store.put('member', m.id, m);
    }
    for (const m of store.members())
      if (!active.has(m.id) && m.end > now) {
        store.stopSharing(m.id);
        store.put('member', m.id, { ...m, end: now });
      }
    store.put('sync', 'at', now);
  });
}
