// The live roster must include every checked-in volunteer, however many: the database API
// returns at most 1,000 rows per request. No network, no .env.local.
import test from 'node:test';
import assert from 'node:assert/strict';

test('a shift with 2,500 checked-in volunteers puts all 2,500 on the live roster', async () => {
  const original = global.fetch;
  Object.assign(process.env, {
    TRACKING_MODE: 'live',
    NEXT_PUBLIC_SUPABASE_URL: 'https://roster.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic',
  });
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const people = Array.from({ length: 2500 }, (_, i) => 'r' + String(i).padStart(5, '0'));
  const requests: string[] = [];
  global.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const table = url.pathname.split('/').pop()!;
    requests.push(table);
    // Like the real API: at most 1,000 rows, from the requested offset.
    const page = <T>(rows: T[]) => {
      const from = Number(url.searchParams.get('offset') || 0);
      const limit = Math.min(Number(url.searchParams.get('limit') || 1000), 1000);
      return Response.json(rows.slice(from, from + limit));
    };
    if (table === 'ops_shifts')
      return Response.json([{
        id: 'shift', name: 'Day', team_id: 'team', shift_date: day, start_time: '00:00:00', end_time: '23:59:59',
        location: 'AICC', sector: 'Protocol',
        ops_teams: { name: 'Gate', sector: 'Protocol', status: 'active', supervisor_admin_id: 'sup', co_supervisor_admin_id: null, ops_team_leads: [] },
      }]);
    if (table === 'ops_team_members') return page(people.map((registration_id) => ({ team_id: 'team', registration_id })));
    if (table === 'ops_attendance')
      return page(people.map((registration_id) => ({
        shift_id: 'shift', registration_id, status: 'present', checked_in_at: null,
        registrations: { first_name: 'V', middle_name: null, last_name: registration_id, registration_id, review_status: 'approved' },
      })));
    if (table === 'admins') return Response.json([{ id: 'sup', full_name: 'Supervisor' }]);
    throw Error('Unexpected request ' + table);
  };
  try {
    const { syncRoster } = await import('../app/lib/tracking/roster');
    const rows = new Map<string, unknown>();
    const store = {
      get: (kind: string, key: string) => rows.get(kind + '|' + key),
      put: (kind: string, key: string, value: unknown) => void rows.set(kind + '|' + key, value),
      transaction: <T>(fn: () => T) => fn(),
      members: () => [...rows].filter(([k]) => k.startsWith('member|')).map(([, v]) => v),
      stopSharing: () => {},
    };
    await syncRoster(store as never, Date.now(), true);
    const volunteers = [...rows.keys()].filter((k) => k.startsWith('member|shift:v:'));
    assert.equal(volunteers.length, 2500, 'every checked-in volunteer is on the roster');
    assert.equal(requests.filter((t) => t === 'ops_attendance').length, 3, 'read in pages of 1,000');
  } finally {
    global.fetch = original;
  }
});
