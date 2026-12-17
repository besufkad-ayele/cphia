// Optional integration test. Supply @electric-sql/pglite via NODE_PATH.
const { PGlite } = require('@electric-sql/pglite');
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
test('Migration 033 enforces private access and append-only incident history', async () => {
  const db = new PGlite();
  try {
    await db.exec(readFileSync('tests/course-local-fixtures.sql', 'utf8'));
    const sql = readFileSync('supabase/migrations/033_alert_center.sql', 'utf8');
    await db.exec(readFileSync('supabase/migrations/034_alert_coordination.sql', 'utf8'));
    await db.exec(sql);
    await db.exec(sql);
    const id = crypto.randomUUID();
    const record = {
      id,
      revision: 1,
      reporter: 'v:test',
      confidential: true,
      officer: 'a:safe',
      timeline: [{ action: 'Submitted' }],
    };
    await db.query('insert into alert_incidents(id,record) values ($1,$2)', [id, record]);
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.exec('select * from alert_coordination'), /permission denied/);
      await assert.rejects(db.exec('select * from alert_incidents'), /permission denied/);
      for(const table of ['alert_settings','alert_responders']) {
        await assert.rejects(db.exec('select * from '+table), /permission denied/);
      }
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    record.timeline.push({ action: 'Cancel', text: 'practice' });
    record.revision++;
    await db.query('update alert_incidents set revision=2,record=$1', [record]);
    record.timeline[0].action = 'Edited';
    record.timeline.push({ action: 'Message' });
    record.revision++;
    await assert.rejects(
      db.query('update alert_incidents set revision=3,record=$1', [record]),
      /Invalid incident update/,
    );
  } finally {
    await db.close();
  }
});
