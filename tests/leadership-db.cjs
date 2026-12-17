// Isolated PostgreSQL. No network, environment credentials or external data.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');

test('Per-volunteer access, temporary cover, transfer, attendance and event expiry', async () => {
  const db = new PGlite();
  const sql = async (query, args) => (await db.query(query,args)).rows;
  try {
    await db.exec(readFileSync('tests/course-local-fixtures.sql','utf8'));
    await db.exec(`
      alter table ops_cohorts add column status text default 'active', add column ends_on date;
      alter table ops_teams add column name text default 'Hall';
      alter table ops_team_members add column id uuid primary key default gen_random_uuid();
      alter table ops_team_leads add column id uuid primary key default gen_random_uuid();
      create table ops_shifts(id uuid primary key default gen_random_uuid(),team_id uuid,cohort_id uuid,
        name text,shift_date date,start_time time,end_time time,location text,kind text default 'ops',
        sheet_status text default 'open',submitted_by uuid,submitted_at timestamptz);
      create table ops_attendance(shift_id uuid,registration_id uuid,status text,marked_by uuid,
        checked_in_at timestamptz,updated_at timestamptz,unique(shift_id,registration_id));
      insert into admins(id,status,role_key,full_name) select gen_random_uuid(),'active',role,name
        from (values ('zone_captain','A'),('co_zone_captain','B'),('supervisor','S'),('supervisor','Other')) v(role,name);
      update ops_teams set supervisor_admin_id=(select id from admins where full_name='S');
      insert into ops_team_leads(team_id,admin_id) select t.id,a.id from ops_teams t,admins a where a.role_key like '%captain';
      insert into ops_team_members(team_id,registration_id) select t.id,r.id from ops_teams t,registrations r;
      insert into ops_shifts(team_id,cohort_id) select id,cohort_id from ops_teams;
    `);
    await db.exec(readFileSync('supabase/migrations/037_leadership.sql','utf8'));
    const [a,b,other,s] = await sql('select a.id,l.id placement from admins a left join ops_team_leads l on l.admin_id=a.id order by full_name');
    const [x,y] = await sql('select * from ops_team_members');
    const [{id:shift}] = await sql('select id from ops_shifts');
    const roster = async who => (await sql('select lead_roster($1) r',[who.id]))[0].r;
    const assign = (ids,lead,until=null) => sql('select assign_captain($1,$2,$3,$4,$5)',[other.id,x.team_id,ids,lead?.placement,until]);
    const mark = (who,person,status='present') => sql('select lead_attendance($1,$2,$3,$4)',[who.id,shift,person?.registration_id ?? null,status]);
    assert.deepEqual(await roster(a),[]);
    assert.deepEqual(await roster(other),[]);
    assert.equal((await roster(s))[0].members.length,2);
    const [foreign] = await sql('insert into ops_team_leads(team_id,admin_id) values(gen_random_uuid(),$1) returning id placement',[a.id]);
    await assert.rejects(assign([x.id],foreign));
    await assign([x.id,y.id],a);
    await sql("update ops_teams set status='archived'");
    assert.deepEqual(await roster(a),[]);
    assert.deepEqual(await roster(s),[]);
    await sql("update ops_teams set status='active'");
    await sql("insert into ops_cohort_members select $1,cohort_id,'withdrawn' from ops_teams",[x.registration_id]);
    assert.equal((await roster(a))[0].members.length,1);
    await assert.rejects(mark(a,x));
    await sql("update ops_cohort_members set status='approved'");
    await assign([y.id],b);
    assert.deepEqual((await roster(a))[0].members.map(m=>m.id),[x.registration_id]);
    await assert.rejects(mark(a,y));
    await mark(a,x);
    assert.deepEqual((await roster(b))[0].shifts[0].marks,{});
    await assert.rejects(assign([x.id,crypto.randomUUID()],b));
    assert.equal((await roster(a))[0].members.length,1);
    await assign([x.id],b,new Date(Date.now()+3600000).toISOString());
    assert.deepEqual(await roster(a),[]);
    assert.equal((await roster(b))[0].members.length,2);
    await sql("update ops_team_members set cover_until=now()-interval '1 second' where id=$1",[x.id]);
    assert.equal((await roster(a))[0].members.length,1);
    await assign([x.id],b);
    await assert.rejects(mark(a,x));
    await assert.rejects(mark(b,null,'submit'));
    await mark(s,null,'submit');
    await assert.rejects(mark(b,y));
    assert.equal((await roster(s))[0].shifts[0].marks[y.registration_id],'absent');
    await sql('delete from ops_team_leads where admin_id=$1',[b.id]);
    assert.deepEqual(await roster(b),[]);
    assert.ok((await sql('select * from ops_assignment_history')).length >= 7);
    await sql("update ops_cohorts set ends_on=current_date-1");
    assert.deepEqual(await roster(s),[]);
    for(const role of ['anon','authenticated']) {
      await sql('set role '+role);
      await assert.rejects(roster(s),/permission denied/);
      await assert.rejects(sql('select * from leadership_scope'),/permission denied/);
      await assert.rejects(sql('select * from ops_assignment_history'),/permission denied/);
      await sql('reset role');
    }
  } finally { await db.close(); }
});
