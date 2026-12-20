// Row-level tracking commits (migration 043) on an in-memory Postgres. No network, no .env.local.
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
    if (legacyOnly && (name === 'tracking_read' || name === 'tracking_write'))
      return Response.json({ code: 'PGRST202', message: 'Could not find the function' }, { status: 404 });
    return Response.json(await sql.rpc(name, JSON.parse(String(init?.body))));
  };
  const { withTracking } = await import('../app/lib/tracking/persistence');
  return { sql, calls, withTracking };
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
    const before = calls.tracking_write ?? 0;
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
    assert.equal((calls.tracking_write ?? 0) - before, 120, 'no batch from different people was retried');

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
    const stale = await sql.rpc('tracking_read', { p_view: 'person', p_key: 'v:1', p_sent: [] });
    const row = stale.entries.find((e: unknown[]) => e[0] === 'member');
    await withTracking({ view: 'person', key: 'v:1' }, (s) => s.put('member', 's:v:1', { ...s.get<object>('member', 's:v:1'), duty: 'Break' }));
    assert.equal(
      await sql.rpc('tracking_write', {
        p_expect: [['member', 's:v:1', row[3]]], p_guard: stale.guard, p_seq: stale.seq,
        p_changes: [['member', 's:v:1', { ...row[2], readings: 99 }]], p_prune: false,
      }),
      false,
    );
  } finally {
    global.fetch = original;
    await sql.close();
  }
});

test('without migration 043 the store falls back to the original whole-board commits', { skip }, async () => {
  const original = global.fetch;
  const { sql, calls, withTracking } = await setup(true);
  try {
    const key = randomUUID();
    await withTracking({ view: 'board' }, (s) => s.put('config', key, 1));
    assert.equal(await withTracking({ view: 'person', key: 'v:1' }, (s) => s.get('config', key)), 1);
    assert.ok(calls.tracking_commit >= 1 && calls.tracking_snapshot >= 2);
  } finally {
    global.fetch = original;
    await sql.close();
  }
});
