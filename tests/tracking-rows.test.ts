// Row-level tracking commits (migration 050) on an in-memory Postgres. No network, no .env.local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const day = 86400000;
// Like the other database tests, this needs the optional in-memory Postgres package.
let pglite = true;
try {
  require.resolve('@electric-sql/pglite');
} catch {
  pglite = false;
}
const skip = pglite ? false : 'needs the optional @electric-sql/pglite package';

async function setup(legacyOnly = false) {
  const sql = await require('./tracking-postgres.cjs').start();
  const calls: Record<string, number> = {};
  Object.assign(process.env, {
    TRACKING_MODE: 'live',
    NEXT_PUBLIC_SUPABASE_URL: 'https://rows.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic',
  });
  global.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.hostname, 'rows.invalid');
    const name = url.pathname.split('/').pop()!;
    calls[name] = (calls[name] ?? 0) + 1;
    if (legacyOnly && ['tracking_read', 'tracking_write', 'tracking_save', 'tracking_changes', 'tracking_load'].includes(name))
      return Response.json({ code: 'PGRST202', message: 'Could not find the function' }, { status: 404 });
    return Response.json(await sql.rpc(name, JSON.parse(String(init?.body))));
  };
  const { withTracking, changeFeed, forgetRowMode } = await import('../app/lib/tracking/persistence');
  forgetRowMode();
  return { sql, calls, withTracking, changeFeed };
}

test('readings from different people never collide; the same row is never lost', { skip }, async () => {
  const original = global.fetch;
  const { sql, calls, withTracking } = await setup();
  try {
    const now = Date.now();
    const people = Array.from({ length: 120 }, (_, i) => 'v:' + i);
    await withTracking({ view: 'board' }, (store) => {
      store.put('zone', 'hall', { id: 'hall', team: 't', points: [{ lat: 9, lng: 38 }], radius: 100 });
      for (const p of people)
        store.put('member', 's:' + p, { id: 's:' + p, person: p, team: 't', start: now - day / 2, end: now + day / 2, duty: 'On duty' });
      store.put('member', 's:old', { id: 's:old', person: 'v:0', team: 't', start: now - 9 * day, end: now - 8 * day });
    });

    // One person's view holds their own rows, the zones and the configuration only.
    const mine = await withTracking({ view: 'person', key: 'v:3' }, (store) => ({
      members: store.members().map((m) => m.id),
      hall: !!store.get('zone', 'hall'),
      others: store.all<{ person: string }>('member').filter((m) => m.person !== 'v:3').length,
    }));
    assert.deepEqual(mine, { members: ['s:v:3'], hall: true, others: 0 });

    // 120 people each save a reading at the same moment: every one succeeds at the first try.
    const before = calls.tracking_save ?? 0;
    const saved = await Promise.all(
      people.map((p) =>
        withTracking({ view: 'person', key: p }, async (store) => {
          const m = store.get<{ id: string; readings?: number }>('member', 's:' + p)!;
          await new Promise((r) => setTimeout(r, Math.random() * 10));
          store.put('member', m.id, { ...m, readings: (m.readings ?? 0) + 1 });
          store.put('check', 'c:' + p, { id: 'c:' + p, member: m.id, due: now });
          store.audit(p, 'foreground', m.id);
        }),
      ),
    );
    assert.equal(saved.length, 120);
    assert.equal((calls.tracking_save ?? 0) - before, 120, 'no batch from different people was retried');

    // The same person's row, changed twice at once: both increments survive.
    const bump = () =>
      withTracking({ view: 'person', key: 'v:7' }, async (store) => {
        const m = store.get<{ id: string; readings: number }>('member', 's:v:7')!;
        await new Promise((r) => setTimeout(r, 5));
        store.put('member', m.id, { ...m, readings: m.readings + 1 });
      });
    await Promise.all([bump(), bump(), bump()]);
    const count = await withTracking({ view: 'person', key: 'v:7' }, (s) => s.get<{ readings: number }>('member', 's:v:7')!.readings);
    assert.equal(count, 4);

    // A new row created by two batches at once: the second sees the first (write counter).
    const create = () =>
      withTracking({ view: 'board' }, async (store) => {
        const n = store.get<number>('config', 'created') || 0;
        await new Promise((r) => setTimeout(r, 5));
        store.put('config', 'created', n + 1);
      });
    await Promise.all([create(), create()]);
    assert.equal(await withTracking({ view: 'board' }, (s) => s.get('config', 'created')), 2);

    // A zone change while a reading is being judged makes the reading run again with the new zone.
    let runs = 0;
    await withTracking({ view: 'person', key: 'v:9' }, async (store) => {
      runs++;
      const radius = store.get<{ radius: number }>('zone', 'hall')!.radius;
      if (runs === 1)
        await withTracking({ view: 'board' }, (s) => s.put('zone', 'hall', { ...s.get<object>('zone', 'hall'), radius: 150 }));
      store.put('check', 'judged:v:9', { member: 's:v:9', due: now, radius });
    });
    assert.equal(runs, 2);
    const judged = await withTracking({ view: 'person', key: 'v:9' }, (s) => s.get<{ radius: number }>('check', 'judged:v:9'));
    assert.equal(judged!.radius, 150);

    // A row that changed after it was read is refused, then retried on fresh data.
    const stale = await sql.rpc('tracking_load', { p_view: 'person', p_key: 'v:1', p_sent: [] });
    const row = stale.entries.find((e: unknown[]) => e[0] === 'member');
    await withTracking({ view: 'person', key: 'v:1' }, (s) => s.put('member', 's:v:1', { ...s.get<object>('member', 's:v:1'), duty: 'Break' }));
    assert.equal(
      await sql.rpc('tracking_save', {
        p_view: 'person', p_key: 'v:1', p_sent: [], p_expect: [['member', 's:v:1', row[3]]], p_guard: stale.guard,
        p_changes: [['member', 's:v:1', { ...row[2], readings: 99 }]], p_prune: false, p_teams: ['t'],
      }),
      false,
    );
  } finally {
    global.fetch = original;
    await sql.close();
  }
});

test('without migration 050 the store falls back to the original whole-board commits', { skip }, async () => {
  const original = global.fetch;
  const { sql, calls, withTracking } = await setup(true);
  try {
    const key = randomUUID();
    await withTracking({ view: 'board' }, (s) => s.put('config', key, 1));
    assert.equal(await withTracking({ view: 'person', key: 'v:1' }, (s) => s.get('config', key)), 1);
    assert.ok(calls.tracking_commit >= 1 && calls.tracking_snapshot >= 2);
    assert.equal(calls.tracking_save ?? 0, 0);
  } finally {
    global.fetch = original;
    await sql.close();
  }
});

test('team views, per-team live updates, and matching view rules for reads and saves', { skip }, async () => {
  const original = global.fetch;
  const { sql, withTracking, changeFeed } = await setup();
  try {
    const now = Date.now();
    const member = (p: string, team: string, end = now + day / 2) => ({ id: 's:' + p, person: p, team, start: now - day / 2, end });
    await withTracking({ view: 'board' }, (store) => {
      for (let i = 0; i < 6; i++) store.put('member', 's:g' + i, member('g' + i, 'gate'));
      for (let i = 0; i < 6; i++) store.put('member', 's:h' + i, member('h' + i, 'hall'));
      store.put('member', 's:old', member('old', 'gate', now - 3 * day));
      store.put('member', 's:lead', member('lead', 'office'));
      for (const p of ['g1', 'h1', 'old']) {
        store.put('check', 'c:' + p, { id: 'c:' + p, member: 's:' + p, due: now });
        store.put('consent', 's:' + p, true);
        store.put('stream', 'replay:s:' + p, now);
      }
      store.put('push', 'g1', { endpoint: 'x' });
    });

    // A gate captain loads the gate team and their own row, nothing from the hall.
    const seen = await withTracking({ view: 'teams', key: 'lead', teams: ['gate'] }, (store) =>
      store.members().map((m) => m.id).sort());
    assert.deepEqual(seen, ['s:g0', 's:g1', 's:g2', 's:g3', 's:g4', 's:g5', 's:lead']);
    const hall = await withTracking({ view: 'teams', key: 'lead', teams: ['gate'] }, (store) =>
      [store.get('check', 'c:h1'), store.get('consent', 's:h1'), store.get('stream', 'replay:s:h1')]);
    assert.deepEqual(hall, [undefined, undefined, undefined]);

    // Saving the read rules: tracking_in_view agrees with tracking_read for every row and view.
    const all = (await sql.rpc('tracking_load', { p_view: 'history', p_key: 'x', p_sent: [] })).entries as unknown[][];
    const everything = [...all, ['push', 'g1', { endpoint: 'x' }], ['trail', 'x', { member: 's:g1', captured: now }]];
    for (const [view, key, sent] of [
      ['board', 'lead', []], ['person', 'g1', []], ['teams', 'lead', ['gate']], ['teams', 'h2', ['office']],
      ['history', 'lead', []], ['device', 'g1', []], ['replay', 's:g1', []],
    ] as [string, string, string[]][]) {
      const read = new Set(((await sql.rpc('tracking_load', { p_view: view, p_key: key, p_sent: sent })).entries as unknown[][])
        .map((e) => e[0] + '|' + e[1]));
      for (const [k, ky, v] of everything) {
        const inView = (await sql.rpc('in_view', { view, key, sent, k, ky, v })) as boolean;
        const stored = !!(await sql.rpc('exists', { k, ky }));
        if (stored) assert.equal(inView, read.has(k + '|' + ky), view + ' ' + key + ' ' + k + ' ' + ky);
      }
    }

    // A captain's save sends a signal for their team only; settings go to everyone.
    const feed = changeFeed();
    assert.equal(await feed(), undefined, 'the first call only sets the starting point');
    await withTracking({ view: 'teams', key: 'lead', teams: ['gate'] }, (s) =>
      s.put('member', 's:g2', { ...s.get<object>('member', 's:g2'), duty: 'Break' }));
    assert.deepEqual(await feed(), ['gate']);
    assert.equal(await feed(), undefined, 'each change is reported once');
    await withTracking({ view: 'person', key: 'h1' }, (s) => s.put('consent', 's:h1', false));
    await withTracking({ view: 'board' }, (s) => s.audit('x', 'export', 'all'));
    assert.deepEqual(await feed(), ['hall'], 'audit rows send no signal');
    await withTracking({ view: 'board' }, (s) => s.put('config', 'settings', { interval: 120 }));
    assert.deepEqual(await feed(), ['*']);
    // The legacy live revision row is no longer written by row-level saves.
    assert.equal(await withTracking({ view: 'revision' }, (s) => s.get('config', 'board-revision')), undefined);

    // A row a team save expected absent, created meanwhile where it could see it, is a conflict;
    // one it could not see (another team) is not.
    const read = await sql.rpc('tracking_load', { p_view: 'teams', p_key: 'lead', p_sent: ['gate'] });
    await withTracking({ view: 'board' }, (s) => {
      s.put('check', 'new:g3', { id: 'new:g3', member: 's:g3', due: now });
      s.put('check', 'new:h3', { id: 'new:h3', member: 's:h3', due: now });
    });
    const save = (key: string) => sql.rpc('tracking_save', {
      p_view: 'teams', p_key: 'lead', p_sent: ['gate'], p_expect: [['check', key, null]], p_guard: read.guard,
      p_changes: [['check', key, { id: key, member: 's:x', due: now }]], p_prune: false, p_teams: [],
    });
    assert.equal(await save('new:g3'), false);
    assert.equal(await save('new:h3'), true);
  } finally {
    global.fetch = original;
    await sql.close();
  }
});
