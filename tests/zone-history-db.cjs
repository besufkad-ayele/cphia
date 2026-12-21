// Migration 041 on an isolated in-memory PostgreSQL. Never connects to Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

const file = (name) => readFileSync('supabase/migrations/' + name, 'utf8');
const change = (key, action, at, zone) => [
  'zoneChange', key, { actor: 'a:admin', at, action, before: action === 'Created' ? undefined : zone, after: action === 'Removed' ? undefined : zone },
];

test('041 keeps every zone change permanently and append-only', async () => {
  const db = new PGlite();
  await db.exec('create role service_role bypassrls; create role anon; create role authenticated;');
  await db.exec(file('035_live_tracking.sql'));
  await db.exec(file('036_tracking_history.sql'));
  const zone = { id: 'z1', team: 'team-1', name: 'Gate', points: [{ lat: 9, lng: 38 }], radius: 50 };
  // A change written before the migration is backfilled.
  await db.query("insert into tracking_entries values('zoneChange','before-041',$1,$2)", [
    JSON.stringify(change('x', 'Created', 1000, zone)[2]), 1000,
  ]);
  const migration = file('041_zone_history.sql');
  await db.exec(migration);
  await db.exec(migration); // Re-running is harmless.
  let rows = (await db.query('select change_key, zone_id, team_id, action from tracking_zone_history order by id')).rows;
  assert.deepEqual(rows, [{ change_key: 'before-041', zone_id: 'z1', team_id: 'team-1', action: 'Created' }]);

  await db.exec('set role service_role');
  const rpc = async (sql, args) => (await db.query(sql, args)).rows[0].result;
  const snapshot = () => rpc("select tracking_snapshot('history','','{}') as result");
  const commit = (revision, changes, prune = false) =>
    rpc('select tracking_commit($1,$2,$3) as result', [revision, JSON.stringify(changes), prune]);

  const now = Date.now();
  let s = await snapshot();
  assert.equal(await commit(s.revision, [['zone', 'z1', zone], change('c1', 'Edited', now, zone)]), true);
  // A stale revision commits nothing, so it records nothing.
  assert.equal(await commit(s.revision, [change('c2', 'Removed', now, zone)]), false);
  rows = (await db.query('select change_key from tracking_zone_history order by id')).rows;
  assert.deepEqual(rows.map((r) => r.change_key), ['before-041', 'c1']);

  // Retention pruning removes the working entries but never the history.
  await db.exec('reset role');
  await db.exec("update tracking_entries set updated = 1 where kind = 'zoneChange'");
  await db.exec('set role service_role');
  s = await snapshot();
  assert.equal(await commit(s.revision, [], true), true);
  const left = (await db.query("select count(*)::int n from tracking_entries where kind = 'zoneChange'")).rows[0].n;
  assert.equal(left, 0);
  assert.equal((await db.query('select count(*)::int n from tracking_zone_history')).rows[0].n, 2);

  // The server can read but never write, edit or delete history directly.
  await assert.rejects(db.exec("insert into tracking_zone_history(change_key,zone_id,team_id,action,actor,changed_at) values('f','z','t','x','a',now())"), /permission denied/);
  await assert.rejects(db.exec("update tracking_zone_history set action = 'x'"), /permission denied/);
  await assert.rejects(db.exec('delete from tracking_zone_history'), /permission denied/);
  await db.exec('reset role');
  // Even the owner's ordinary statements are refused.
  await assert.rejects(db.exec("update tracking_zone_history set action = 'x'"), /append-only/);
  await assert.rejects(db.exec('delete from tracking_zone_history'), /append-only/);
  await assert.rejects(db.exec('truncate tracking_zone_history'), /append-only/);
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(db.exec('select * from tracking_zone_history'), /permission denied/);
    await db.exec('reset role');
  }
  await db.close();
});
