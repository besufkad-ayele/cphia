import { getSupabaseAdmin } from '../supabase/server';
import { shiftTime, type Member, type Role } from './model';
import { type TrackingStore, sample } from './store';

type Registration = {
  first_name: string; middle_name: string | null; last_name: string | null;
  registration_id: string; review_status: string;
};
type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

// Reads every row, 1,000 at a time (the API's limit per request).
async function pages<T>(query: (from: number, to: number) => Page<T>) {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error || !data) throw Error('Roster lookup failed');
    all.push(...data);
    if (data.length < 1000) return all;
  }
}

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
      'id,name,team_id,shift_date,start_time,end_time,location,sector,ops_teams!inner(name,sector,status,supervisor_admin_id,co_supervisor_admin_id,ops_team_leads(admin_id))',
    )
    .in('shift_date', [date(now), date(now - 86400000)])
    .neq('sheet_status', 'verified');
  if (shifts.error) throw Error('Shift lookup failed');
  const live = shifts.data.filter((shift) => {
    const times = shiftTime(shift.shift_date, shift.start_time, shift.end_time);
    return times.start <= now && times.end > now;
  });
  // Team members and attendance are read separately, page by page: embedded in the shift
  // query they were cut at the API's 1,000-row limit, silently dropping everyone after that.
  const teamIds = [...new Set(live.map((s) => s.team_id))];
  const shiftIds = live.map((s) => s.id);
  const members = teamIds.length
    ? await pages<{ team_id: string; registration_id: string }>((from, to) =>
        db.from('ops_team_members').select('team_id,registration_id').in('team_id', teamIds)
          .order('team_id').order('registration_id').range(from, to))
    : [];
  type Mark = {
    shift_id: string; registration_id: string; status: string; checked_in_at: string | null;
    registrations: Registration | Registration[] | null;
  };
  const marks = shiftIds.length
    ? await pages<Mark>((from, to) =>
        db.from('ops_attendance')
          .select('shift_id,registration_id,status,checked_in_at,registrations(first_name,middle_name,last_name,registration_id,review_status)')
          .in('shift_id', shiftIds).in('status', ['present', 'late'])
          .order('shift_id').order('registration_id').range(from, to))
    : [];
  const teamMembers = new Map<string, Set<string>>();
  for (const m of members) {
    if (!teamMembers.has(m.team_id)) teamMembers.set(m.team_id, new Set());
    teamMembers.get(m.team_id)!.add(m.registration_id);
  }
  const shiftMarks = new Map<string, Mark[]>();
  for (const m of marks) {
    if (!shiftMarks.has(m.shift_id)) shiftMarks.set(m.shift_id, []);
    shiftMarks.get(m.shift_id)!.push(m);
  }
  const roster: Member[] = [];
  for (const shift of live) {
    const times = shiftTime(shift.shift_date, shift.start_time, shift.end_time);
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
    const members = teamMembers.get(shift.team_id) ?? new Set<string>();
    for (const mark of shiftMarks.get(shift.id) ?? []) {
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
          Date.parse(mark.checked_in_at ?? '') || undefined,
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
