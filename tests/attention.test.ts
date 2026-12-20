// Attention order, tallies and presets. Pure functions, no database or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { byCaptain, byNeed, medianDelay, need, presets, tally } from '../app/lib/tracking/attention';
import type { Row } from '../app/lib/tracking/model';

const now = Date.parse('2026-12-20T10:00:00+03:00');
const min = 60000;
const fix = (ago: number) => ({ lat: 9, lng: 38, accuracy: 10, captured: now - ago * min });
const check = (over: Record<string, unknown> = {}) => ({
  id: 'c', member: 'm', due: now - 25 * min, kind: 'Scheduled', result: 'Pending',
  flag: now - 5 * min, escalate: now + 5 * min, reminders: [now - 20 * min, now - 15 * min], ...over,
});
const row = (name: string, over: Record<string, unknown> = {}): Row => ({
  id: name, person: 'v:' + name, name, code: name, role: 'Volunteer', team: 't', space: 'Hall', sector: '',
  shift: 's', venue: 'AICC', start: now - 60 * min, end: now + 60 * min, duty: 'On duty', status: 'Inside',
  last: { ...check(), result: 'Inside', fix: fix(1), received: now - 1 * min + 2000 }, ...over,
}) as unknown as Row;

test('most urgent first: outside, no answer, out of date, open check, no location, break, off posting, OK', () => {
  const rows = [
    row('ok'),
    row('posting', { posting: 'Off posting' }),
    row('break', { duty: 'Break', last: undefined }),
    row('none', { last: undefined }),
    row('open', { pending: check({ flag: now + 5 * min, reminders: [now + 1 * min, now + 3 * min] }) }),
    row('stale', { monitor: 'Stale', last: { ...check(), result: 'Inside', fix: fix(9) } }),
    row('missed', { pending: check() }),
    row('outside', { monitor: 'Captain review', status: 'Outside', last: { ...check(), result: 'Outside', fix: fix(1), outsideSince: now - 12 * min } }),
    row('captain', { role: 'Zone captain' }),
    row('gone', { duty: 'Checked out' }),
  ];
  assert.deepEqual(byNeed(rows, now).map((x) => x.r.name), ['outside', 'missed', 'stale', 'open', 'none', 'break', 'posting', 'ok']);
  assert.equal(need(rows[7], now).label, 'Outside · 12 min');
  assert.equal(need(rows[6], now).label, 'No answer · 25 min');
  assert.equal(need(rows[5], now).label, 'Last seen 9 min');
  const t = tally(rows, now);
  assert.deepEqual(t, { total: 8, ok: 2, outside: 1, noAnswer: 1, stale: 1, unknown: 3, escalated: 0 });
});

test('supervisor groups by captain, escalations first, no captain last', () => {
  const rows = [
    row('a1', { captain: 'Captain A' }),
    row('a2', { captain: 'Captain A', monitor: 'Outside', last: { ...check(), result: 'Outside', fix: fix(1) } }),
    row('b1', { captain: 'Captain B', monitor: 'Supervisor review', last: { ...check(), result: 'Outside', fix: fix(1) } }),
    row('n1'),
  ];
  const groups = byCaptain(rows, now);
  assert.deepEqual(groups.map((g) => g.captain), ['Captain B', 'Captain A', '']);
  assert.equal(groups[0].t.escalated, 1);
  assert.equal(groups[1].t.outside, 1);
  assert.equal(groups[1].t.ok, 1);
});

test('delay uses fresh readings only', () => {
  const rows = [
    row('a', { last: { ...check(), fix: fix(1), received: now - 1 * min + 1000 } }),
    row('b', { last: { ...check(), fix: fix(2), received: now - 2 * min + 3000 } }),
    row('old', { last: { ...check(), fix: fix(30), received: now - 30 * min + 60000 } }),
  ];
  assert.equal(medianDelay(rows, now, 5), 2);
  assert.equal(medianDelay([row('x', { last: undefined })], now, 5), null);
});

test('every preset passes the server ordering rules', () => {
  for (const [name, p] of Object.entries(presets)) {
    assert.ok(p.interval >= 30, name);
    assert.ok(p.first < p.second && p.second < p.deadline && p.deadline < p.escalation && p.escalation < p.interval, name);
  }
});
