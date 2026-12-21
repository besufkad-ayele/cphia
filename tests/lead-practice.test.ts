import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceRoster, practiceCheck } from '../app/lib/tracking/lead-practice';

test('captain sees one fictional assignment, supervisor sees both teams and their captains', () => {
  const captain = practiceRoster('captain', 1000);
  const supervisor = practiceRoster('supervisor', 1000);
  assert.deepEqual(captain.zones.map(z => z.team), ['gate']);
  assert.equal(captain.rows.length, 3);
  assert.ok(captain.rows.every(row => row.role === 'Volunteer' && row.captain === 'Liya' && row.team === 'gate'));
  assert.equal(supervisor.rows.length, 8);
  assert.equal(supervisor.rows.filter(r => r.role === 'Zone captain').length, 2);
  assert.ok(supervisor.rows.every(row => row.last?.fix && row.id.startsWith('demo-')));
  for (const person of supervisor.rows.filter(r => r.role === 'Volunteer')) {
    assert.ok(supervisor.rows.some(r => r.name === person.captain && r.team === person.team && r.role === 'Zone captain'));
  }
});

test('a practice request and reply stay inside the assigned roster and reset cleanly', () => {
  const { rows } = practiceRoster('captain', 1000);
  assert.deepEqual(practiceCheck(rows, 'demo-hall-0', 'request', 2000), rows);
  const id = rows[2].id;
  assert.equal(rows[2].status, 'Outside');
  const pending = practiceCheck(rows, id, 'request', 2000);
  assert.equal(pending[2].pending?.due, 2000);
  assert.equal(pending.filter(row => row.pending).length, 1);
  assert.deepEqual(practiceCheck(pending, id, 'request', 3000), pending);
  const answered = practiceCheck(pending, id, 'answer', 4000);
  assert.equal(answered[2].pending, undefined);
  assert.equal(answered[2].status, 'Inside');
  assert.equal(answered[2].last?.fix?.captured, 4000);
  assert.deepEqual(practiceRoster('captain', 1000).rows, rows);
});
