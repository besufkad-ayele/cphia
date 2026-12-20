// Migration 042 on an isolated in-memory PostgreSQL. Never connects to Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('042 stores supervisor requests and freezes decided ones', async () => {
  const db = new PGlite();
  await db.exec(`create role service_role bypassrls; create role anon; create role authenticated;
    create table public.admins(id uuid primary key);
    create table public.ops_teams(id uuid primary key);
    insert into admins values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
    insert into ops_teams values ('00000000-0000-0000-0000-0000000000aa');`);
  const sql = readFileSync('supabase/migrations/042_supervisor_team_requests.sql', 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  await db.exec('grant usage on schema public to service_role; set role service_role');
  const team = '00000000-0000-0000-0000-0000000000aa', sup = '00000000-0000-0000-0000-000000000001', adm = '00000000-0000-0000-0000-000000000002';
  const { rows } = await db.query("insert into ops_team_requests(team_id, requested_by, kind, payload) values ($1,$2,'edit_space','{\"name\":\"Hall B\"}') returning id, status", [team, sup]);
  assert.equal(rows[0].status, 'pending');
  await assert.rejects(db.query("insert into ops_team_requests(team_id, requested_by, kind) values ($1,$2,'delete_everything')", [team, sup]), /check/);
  await assert.rejects(db.query("update ops_team_requests set status = 'approved' where id = $1", [rows[0].id]), /check/, 'a decision needs a time');
  await assert.rejects(db.query("update ops_team_requests set payload = '{}' where id = $1", [rows[0].id]), /cannot change/);
  await db.query("update ops_team_requests set status = 'approved', decided_by = $2, decided_at = now() where id = $1", [rows[0].id, adm]);
  await assert.rejects(db.query("update ops_team_requests set status = 'rejected', decided_at = now() where id = $1", [rows[0].id]), /already decided/);
  await assert.rejects(db.exec('delete from ops_team_requests'), /permission denied/);
  await db.exec('reset role');
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(db.exec('select * from ops_team_requests'), /permission denied/);
    await db.exec('reset role');
  }
  await db.close();
});
