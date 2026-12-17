// Use only a new in-memory PGlite instance. Never load database URLs.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
async function main() {
  const pg = new PGlite();
  try {
    for (const file of [
      'tests/course-local-fixtures.sql',
      'supabase/migrations/029_courses.sql',
      'supabase/migrations/030_training_bookings.sql',
      'supabase/migrations/031_course_versions.sql',
      'supabase/migrations/032_course_audience.sql',
      'tests/course-storage.sql',
      'tests/course-bookings.sql',
    ]) {
      await pg.exec(readFileSync(file, 'utf8'));
      console.log('Passed', file);
    }
    for (const role of ['anon','authenticated']) {
      await pg.exec('set role ' + role);
      for (const table of ['training_courses','training_enrollments','training_directory','training_delivery','training_dispatch']) {
        await assert.rejects(pg.exec('select * from '+table), /permission denied/);
      }
      await pg.exec('reset role');
    }
    const event = (await pg.query('select id from ops_cohorts')).rows[0].id;
    const create = async (content, status = 'draft') =>
      (
        await pg.query(
          'insert into training_courses(cohort_id,content,status) values($1,$2,$3) returning id',
          [event, JSON.stringify(content), status],
        )
      ).rows[0].id;
    const root = await create(
      { mandatory: true, session: { start: '2099-01-01T09:00', capacity: 1 } },
      'published',
    );
    const version = (number) => create({ edition: { root, number, source: root, from: 1 } });
    const copy = await version(2);
    await assert.rejects(version(3), { code: '23505' });
    await pg.query("update training_courses set status='published' where id=$1", [copy]);
    await assert.rejects(version(2), { code: '23505' });
    await version(3);
    console.log('Passed duplicate edition and draft protection');
    const { rows } = await pg.query(
      'insert into training_enrollments(course_id,registration_id) select $1,id from registrations returning id',
      [root],
    );
    const requests = await Promise.allSettled(
      rows.map((r) =>
        pg.query(
          "update training_enrollments set progress=progress||jsonb_build_object('batch',0) where id=$1",
          [r.id],
        ),
      ),
    );
    assert.equal(requests.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(requests.find((r) => r.status === 'rejected').reason.message, 'Session full');
    assert.equal(
      (await pg.query('select * from training_by_sector(array[$1::uuid])', [event])).rows[0].pending,
      2,
    );
    console.log('Passed two queued booking requests for the last seat and staffing totals');
    const other = (await pg.query("insert into ops_cohorts(code) values('other') returning id")).rows[0].id;
    const lead = crypto.randomUUID(),
      captain = crypto.randomUUID(),
      waiting = crypto.randomUUID();
    const team = (await pg.query('select id from ops_teams')).rows[0].id;
    await pg.query(
      "insert into admins(id,role_key,status) values($1,'supervisor','active'),($2,'zone_captain','active')",
      [lead, captain],
    );
    await pg.query(
      "insert into registrations(id,cohort,review_status,sector) values($1,'test','pending','Desk'),(gen_random_uuid(),'other','approved','Desk')",
      [waiting],
    );
    const count = async (id) =>
      Number(
        (await pg.query('select count(*) n from training_enrollments where course_id=$1', [id])).rows[0].n,
      );
    const publish = async (selection, prerequisites = []) => {
      const course = await create({
        audience: {
          everyone: false,
          roles: [],
          teams: [],
          sectors: [],
          individuals: [],
          automatic: false,
          ...selection,
        },
        prerequisites,
      });
      const run = async () =>
        (await pg.query('select training_publish_targeted($1,1) ok', [course])).rows[0].ok;
      assert.equal(await run(), true);
      assert.equal(await run(), false);
      return course;
    };
    const all = await publish({ everyone: true });
    assert.equal(await count(all), 4);
    const leaders = await publish({ roles: ['Supervisor', 'Zone captain'], individuals: ['a:' + lead] });
    assert.equal(await count(leaders), 2);
    const volunteers = await publish({ roles: ['Volunteer'], sectors: ['Desk'], automatic: true }, [root]);
    assert.equal(await count(volunteers), 2);
    const space = await publish({ teams: [team], automatic: true });
    assert.equal(await count(space), 0);
    await pg.query("update registrations set review_status='approved' where id=$1", [waiting]);
    assert.equal(await count(volunteers), 3);
    assert.equal(await count(root), 3);
    assert.equal(await count(all), 4);
    await pg.query('insert into ops_team_members(team_id,registration_id) values($1,$2)', [team, waiting]);
    await pg.query('insert into ops_team_leads(team_id,admin_id) values($1,$2)', [team, captain]);
    await pg.query('update ops_teams set supervisor_admin_id=$1 where id=$2', [lead, team]);
    assert.equal(await count(space), 3);
    assert.equal(await count(volunteers), 3);
    await pg.query("update training_courses set status='archived' where id=$1", [volunteers]);
    await pg.query(
      "insert into registrations(id,cohort,review_status,sector) values(gen_random_uuid(),'test','approved','Desk')",
    );
    assert.equal(await count(volunteers), 3);
    console.log(
      'Passed audience publication, role overlap, team changes, future approval, prerequisites and event isolation',
    );
  } finally {
    await pg.close();
  }
}
main().catch((e) => {
  console.error(e.message, e.where);
  process.exitCode = 1;
});
