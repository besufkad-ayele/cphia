// Lists over 1,000 people (shifts, teams, events) are read completely. The fake API below
// behaves like the real one: at most 1,000 rows per request, from the requested offset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readAll } from '../app/lib/supabase/read-all';
import { withAttendance } from '../app/lib/admin/shift-attendance';
import { seedAbsentRows } from '../app/lib/admin/attendance-sheet';

type Row = Record<string, unknown>;

function fakeApi(tables: Record<string, Row[]>) {
  const requests: string[] = [];
  const upserts: Row[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const table = url.pathname.split('/').pop()!;
    requests.push(table);
    if (init?.method === 'POST') {
      upserts.push(...JSON.parse(String(init.body)));
      return new Response(null, { status: 201 });
    }
    let rows = tables[table] ?? [];
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'offset', 'limit'].includes(key)) continue;
      const [op, ...rest] = value.split('.');
      const arg = rest.join('.');
      if (op === 'eq') rows = rows.filter((r) => String(r[key]) === arg);
      if (op === 'in') {
        const set = new Set(arg.slice(1, -1).split(',').map((v) => v.replace(/^"|"$/g, '')));
        rows = rows.filter((r) => set.has(String(r[key])));
      }
    }
    const from = Number(url.searchParams.get('offset') || 0);
    const limit = Math.min(Number(url.searchParams.get('limit') || 1000), 1000);
    return Response.json(rows.slice(from, from + limit));
  };
  return { client: createClient('https://pages.invalid', 'synthetic', { global: { fetch } }), requests, upserts };
}

const people = (n: number) => Array.from({ length: n }, (_, i) => 'p' + String(i).padStart(5, '0'));

test('readAll reads past 1,000 rows and stops on the last short page', async () => {
  const api = fakeApi({ registrations: people(2345).map((id) => ({ id, review_status: 'approved' })) });
  const { data, error } = await readAll<Row>((from, to) =>
    api.client.from('registrations').select('id').eq('review_status', 'approved').order('id').range(from, to));
  assert.equal(error, null);
  assert.equal(data.length, 2345);
  assert.equal(new Set(data.map((r) => r.id)).size, 2345, 'no duplicates');
  assert.equal(api.requests.length, 3);
});

test('each shift gets all its attendance, not the first 1,000', async () => {
  const big = people(1800).map((id, i) => ({ id: 'a' + i, shift_id: 'big', registration_id: id, status: 'present' }));
  const small = people(3).map((id, i) => ({ id: 'b' + i, shift_id: 'small', registration_id: id, status: 'late' }));
  const api = fakeApi({ ops_attendance: [...big, ...small] });
  const { data, error } = await withAttendance(api.client, [{ id: 'big' }, { id: 'small' }, { id: 'empty' }], 'status, registration_id');
  assert.equal(error, null);
  assert.deepEqual(data!.map((s) => s.ops_attendance.length), [1800, 3, 0]);
});

test('opening a 2,500-person team sheet seeds an absent row for everyone missing', async () => {
  const team = people(2500);
  const api = fakeApi({
    ops_team_members: team.map((id, i) => ({ id: 'm' + i, team_id: 'gate', registration_id: id, registrations: { id, review_status: 'approved' } })),
    // 1,200 already have a row (more than one page), so 1,300 are missing.
    ops_attendance: team.slice(0, 1200).map((id, i) => ({ id: 'a' + i, shift_id: 's1', registration_id: id })),
  });
  const result = await seedAbsentRows(api.client, { id: 's1', kind: 'ops', team_id: 'gate', cohort_id: 'c', sheet_status: 'open' }, 'admin');
  assert.equal(result.seeded, 1300);
  assert.equal(api.upserts.length, 1300);
  assert.ok(api.upserts.every((r) => r.status === 'absent'));
  assert.equal(new Set(api.upserts.map((r) => r.registration_id)).size, 1300);
});
