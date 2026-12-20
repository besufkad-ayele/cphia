// Optional in-memory Postgres backend for the live route test.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
exports.start = async function () {
  const db = new PGlite();
  await db.exec('create role service_role bypassrls; create role anon; create role authenticated;');
  const sql = readFileSync('supabase/migrations/035_live_tracking.sql', 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  const history = readFileSync('supabase/migrations/036_tracking_history.sql','utf8');
  await db.exec(history);
  await db.exec(history);
  const rows = readFileSync('supabase/migrations/043_tracking_row_commits.sql','utf8');
  await db.exec(rows);
  await db.exec(rows);
  const scale = readFileSync('supabase/migrations/044_tracking_scale.sql','utf8');
  await db.exec(scale);
  await db.exec(scale);
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    for (const query of [
      'select * from tracking_entries',
      'select * from tracking_revision',
      "select tracking_snapshot('history','', '{}')",
      "select tracking_commit(null,'[]',true)",
      "select tracking_read('board','', '{}')",
      "select tracking_write('[]',null,0,'[]',true)",
      "select tracking_save('board','','{}','[]',null,'[]',true,'{}')",
      "select tracking_changes(0)",
      "select tracking_load('board','','{}')",
      'select * from tracking_signal',
    ])
      await assert.rejects(db.exec(query), /permission denied/);
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  async function rpc(name, args) {
    if (name === 'tracking_load')
      return (await db.query('select tracking_load($1,$2,$3) as result', [args.p_view, args.p_key, args.p_sent])).rows[0].result;
    if (name === 'tracking_read')
      return (await db.query('select tracking_read($1,$2,$3) as result', [args.p_view, args.p_key, args.p_sent])).rows[0].result;
    if (name === 'tracking_save')
      return (await db.query('select tracking_save($1,$2,$3,$4,$5,$6,$7,$8) as result', [
        args.p_view, args.p_key, args.p_sent, JSON.stringify(args.p_expect), args.p_guard,
        JSON.stringify(args.p_changes), args.p_prune, args.p_teams,
      ])).rows[0].result;
    if (name === 'in_view')
      return (await db.query('select tracking_in_view($1,$2,$3,$4,$5,$6) as result', [
        args.view, args.key, args.sent, args.k, args.ky, JSON.stringify(args.v),
      ])).rows[0].result;
    if (name === 'exists')
      return (await db.query('select exists(select 1 from tracking_entries where kind=$1 and key=$2) as result', [args.k, args.ky])).rows[0].result;
    if (name === 'tracking_changes')
      return (await db.query('select tracking_changes($1) as result', [args.p_after])).rows[0].result;
    if (name === 'tracking_write')
      return (await db.query('select tracking_write($1,$2,$3,$4,$5) as result', [
        JSON.stringify(args.p_expect), args.p_guard, args.p_seq, JSON.stringify(args.p_changes), args.p_prune,
      ])).rows[0].result;
    const result =
      name === 'tracking_snapshot'
        ? await db.query('select tracking_snapshot($1,$2,$3) as result', [
            args.p_view,
            args.p_key,
            args.p_sent,
          ])
        : await db.query('select tracking_commit($1,$2,$3) as result', [
            args.p_revision,
            JSON.stringify(args.p_changes),
            args.p_prune,
          ]);
    return result.rows[0].result;
  }
  const snapshot = (p_view) => rpc('tracking_snapshot', { p_view, p_key: '', p_sent: [] });
  const first = await snapshot('board');
  const commit = {
    p_revision: first.revision,
    p_prune: true,
    p_changes: [
      ['check', 'expired', { due: 1 }],
      ['trail','expired',{member:'t',captured:1}],
      ['trail','recent',{member:'t',captured:Date.now()}],
      ['zone', 'test', { team: 'other' }],
      ['pair', 'old', { expires: 1 }],
      ['push', 'other', { endpoint: 'private' }],
      ['review', 'private', { note: 'test' }],
    ],
  };
  assert.equal(await rpc('tracking_commit', commit), true);
  assert.equal(await rpc('tracking_commit', { ...commit, p_changes: [['zone', 'test']] }), false);
  assert.deepEqual((await snapshot('board')).entries, [['zone', 'test', { team: 'other' }]]);
  assert.equal((await snapshot('history')).entries.length, 2);
  assert.equal(
    (await db.query("select * from tracking_entries where kind in ('check','pair')")).rows.length,
    0,
  );
  assert.equal((await rpc('tracking_snapshot',{p_view:'replay',p_key:'t',p_sent:[]})).entries.length,1);
  assert.equal((await rpc('tracking_snapshot',{p_view:'replay',p_key:'x',p_sent:[]})).entries.length,0);
  const reservation = {
    p_revision: (await snapshot('board')).revision,
    p_prune: false,
    p_changes: [['sent', 'tg-1', true]],
  };
  assert.equal(await rpc('tracking_commit', reservation), true);
  assert.equal(await rpc('tracking_commit', reservation), false);
  assert.equal(await rpc('tracking_commit', { ...reservation, p_changes: [['sent', 'tg-2', true]] }), true);
  return { rpc, close: () => db.close() };
};
