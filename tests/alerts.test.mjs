import test from 'node:test';
import assert from 'node:assert/strict';
import {
  coordinate,
  prepare,
  visiblePosition,
  overdue,
  duplicates,
  deadline,
  alertSummary,
  incidentTab,
  create,
  change,
  allowed,
  present,
  stage,
  configSchema,
  defaultSettings,
  ladder,
  reporterNotice,
  supervisorJoined,
} from '../app/lib/alerts/model.ts';
const now = 1000000;
const hall = { id: 'hall', event: 'aicc', name: 'Hall', active: false, hasLeads: true };
function actor(role, id = role) {
  return { id, role, name: id, areas: [hall] };
}
const volunteer = actor('Volunteer', 'Abebe'),
  admin = actor('Admin'),
  boss = actor('Super admin'),
  med = actor('Medical'),
  security = actor('Security'),
  lead = actor('Zone captain'),
  sup = actor('Supervisor'),
  manager = actor('Incident manager'),
  officer = { ...actor('Safeguarding'), criticalCloser: true };
const contacts = [officer, med, security, manager];
function send(extra = {}, a = volunteer) {
  return create(
    {
      action: 'Send',
      id: crypto.randomUUID(),
      area: 'hall',
      category: 'Medical emergency',
      priority: 'Critical',
      place: 'Gate',
      ...extra,
    },
    a,
    defaultSettings,
    contacts,
    now,
  );
}
function act(i, a, action, extra = {}, at = now) {
  return change(i, { id: i.id, revision: i.revision, action, ...extra }, a, contacts, at);
}
test('off-shift critical routes to matching leads and designated medical responder before management', () => {
  const i = send();
  for (const a of [med, lead, sup]) assert.ok(present(i, a, now));
  for (const a of [
    admin,
    boss,
    manager,
    security,
    actor('Volunteer'),
    { ...lead, areas: [{ ...hall, event: 'elsewhere' }] },
  ])
    assert.equal(present(i, a, now + 59999), null);
  for (const a of [admin, boss, manager]) assert.ok(present(i, a, now + 60000));
  assert.equal(stage(act(i, lead, 'Acknowledge'), now + 60000), 0);
  assert.equal(stage(act(i, lead, 'Acknowledge', {}, now + 60000), now + 60000), 2);
  assert.equal(stage(send({ direct: true }), now), 2);
});
test('direct request restricted, leads can escalate and report upwards', () => {
  const request = { category: 'Zone captain needed', priority: 'Normal' };
  assert.throws(() => send({ ...request, direct: true }));
  for (const a of [sup, lead]) assert.ok(present(send(request, a), boss, now));
  const i = send(request);
  assert.equal(present(i, boss, now), null);
  assert.ok(present(act(i, lead, 'Escalate'), boss, now));
  assert.equal(stage(send(request, { ...volunteer, areas: [{ ...hall, hasLeads: false }] }), now), 2);
});
test('manual or GPS location enforced, no priority downgrade or arbitrary spaces', () => {
  assert.throws(() => send({ place: ' ' }));
  assert.throws(() => send({ area: 'other' }));
  assert.throws(() => send({ priority: 'High' }));
  assert.throws(() => send({ point: { lat: 999, lng: 2 } }));
  assert.ok(send({ place: '', point: { lat: 0, lng: 0 } }));
});
test('safeguarding route stays identified, confidential and restricted indefinitely', () => {
  const input = {
    category: 'Sexual harassment',
    priority: 'High',
    place: '',
    officer: officer.id,
    confidential: false,
  };
  assert.throws(() => send({ ...input, anonymous: true }));
  assert.throws(() => send({ ...input, officer: med.id }));
  const i = send(input);
  assert.equal(i.confidential, true);
  assert.equal(present(i, officer, now).name, 'Abebe');
  for (const a of [med, lead, sup, boss, admin, manager, actor('Safeguarding', 'other')]) {
    assert.equal(present(i, a, now + 86400000), null);
    assert.throws(() => act(i, a, 'Message', { text: 'test' }));
  }
  assert.throws(() => act(i, officer, 'Assign', { target: med.id }));
  const note = act(i, officer, 'Internal note', { text: 'private' });
  assert.equal(present(note, volunteer, now).timeline.length, 1);
  assert.equal(present(note, officer, now).timeline.length, 2);
});
test('cancellation requires a reason and leaves a read-only history', () => {
  const i = send();
  assert.throws(() => act(i, volunteer, 'Cancel'));
  assert.throws(() => act(i, lead, 'Cancel', { text: 'mistake' }));
  const r = act(i, volunteer, 'Cancel', { text: 'mistake' });
  assert.equal(present(r, lead, now).timeline.at(-1).text, 'mistake');
  assert.deepEqual(allowed(r, volunteer, now), []);
});
test('only authorized managers can close critical incidents, with stale writes rejected', () => {
  const r = act(send(), med, 'Respond');
  assert.throws(() => act(r, med, 'On scene', { revision: 1 }));
  const done = act(act(r, med, 'On scene'), med, 'Resolve', { text: 'Complete' });
  for (const a of [volunteer, med, lead, sup]) assert.throws(() => act(done, a, 'Close'));
  for (const a of [admin, boss, manager]) assert.throws(() => act(done, a, 'Close'));
  const confirmed = act(done, volunteer, 'Issue resolved');
  for (const a of [med, lead, sup, volunteer]) assert.throws(() => act(confirmed, a, 'Close'));
  for (const a of [admin, boss, manager]) assert.equal(act(confirmed, a, 'Close').status, 'Closed');
});
test('only the assigned specialist has access, including after reassignment', () => {
  const i = send({ category: 'Security threat', direct: true });
  assert.ok(present(i, security, now));
  assert.equal(present(i, actor('Security', 'someone'), now), null);
  assert.throws(() => act(i, admin, 'Hand over', { target: med.id }));
  const next = act(i, admin, 'Hand over', { target: med.id, text: 'New team requested' });
  assert.equal(present(next, security, now), null);
  assert.ok(present(next, med, now));
});
test('staffing respects the requested number and custom category names must be unique', () => {
  const i = send({ category: 'More volunteers needed', count: 2 }, sup);
  const j = act(i, boss, 'Allocate', { count: 1 });
  assert.throws(() => act(j, admin, 'Allocate', { count: 2 }));
  assert.throws(() =>
    configSchema.parse({ phone: '', extra: [{ label: 'medical EMERGENCY', priority: 'Normal' }] }),
  );
});
test('routine reports go to the selected lead role, critical routing cannot be narrowed', () => {
  const request = { category: 'General assistance', priority: 'Normal' };
  for (const [recipient, yes, no] of [
    ['Zone captain', lead, sup],
    ['Supervisor', sup, lead],
  ]) {
    const i = send({ ...request, recipient });
    assert.ok(present(i, yes, now));
    assert.equal(present(i, no, now), null);
    assert.throws(() => act(i, no, 'Acknowledge'));
    assert.ok(present(i, boss, now + 1200000));
    assert.throws(() => send({ recipient }));
  }
  assert.throws(() => send({ ...request, recipient: 'Admin' }));
  assert.throws(() =>
    send(
      { ...request, recipient: 'Zone captain' },
      { ...volunteer, areas: [{ ...hall, hasCaptain: false }] },
    ),
  );
});
test('leads can choose management recipients and confidential reports ignore routine routes', () => {
  const i = send({ category: 'Overcrowding', priority: 'High', recipient: 'Super admin' }, lead);
  assert.ok(present(i, boss, now));
  assert.equal(present(i, admin, now), null);
  assert.ok(present(i, admin, now + 180000));
  assert.ok(present(act(i, boss, 'Escalate'), admin, now));
  const sensitive = send({
    category: 'Sexual harassment',
    priority: 'High',
    recipient: 'Both leads',
    officer: officer.id,
  });
  assert.equal(sensitive.recipient, undefined);
  assert.equal(present(sensitive, sup, now), null);
});
test('reporter feedback gates closure, resets on rejection, and moves between separate tabs', () => {
  const i = send({ priority: 'Normal', category: 'General assistance' });
  const summary = (r, a = lead) => alertSummary([present(r, a, now)], a === volunteer);
  assert.equal(incidentTab(i), 'Active Alerts');
  assert.equal(summary(i).pending, 1);
  assert.equal(summary(i, volunteer).pending, 1);
  const ack = act(i, lead, 'Acknowledge');
  assert.equal(summary(ack).pending, 0);
  const done = act(ack, lead, 'Resolve', { text: 'Complete' });
  assert.equal(incidentTab(done), 'Pending Closure');
  for (const a of [lead, sup, actor('Volunteer', 'other')]) {
    assert.throws(() => act(done, a, 'Issue resolved'));
    assert.throws(() => act(done, a, 'Issue still exists'));
  }
  assert.throws(() => act(done, lead, 'Close'));
  const again = act(done, volunteer, 'Issue still exists', {}, now + 5000);
  assert.equal(again.cycle, now + 5000);
  assert.equal(again.ack, undefined);
  assert.equal(again.resolved, undefined);
  assert.equal(summary(again).pending, 1);
  assert.equal(incidentTab(again), 'Active Alerts');
  assert.equal(again.timeline.at(-1).action, 'Issue still exists');
  const resolved = act(act(again, lead, 'Respond'), lead, 'Resolve', { text: 'Updated' });
  const confirmed = act(resolved, volunteer, 'Issue resolved');
  assert.throws(() => act(confirmed, volunteer, 'Issue resolved'));
  assert.equal(incidentTab(confirmed), 'Pending Closure');
  const closed = act(confirmed, lead, 'Close');
  assert.equal(incidentTab(closed), 'History');
  const reopened = act(closed, volunteer, 'Reopen', { text: 'Returned' });
  assert.equal(reopened.confirmedAt, undefined);
  assert.equal(incidentTab(reopened), 'Active Alerts');
  assert.equal(incidentTab(act(reopened, volunteer, 'Cancel', { text: 'Reported twice' })), 'History');
});
test('confidential feedback stays restricted throughout the closure cycle', () => {
  const i = send({ category: 'Sexual harassment', priority: 'High', officer: officer.id });
  assert.deepEqual(alertSummary([present(i, officer, now)]), { pending: 1, privatePending: true });
  const done = act(act(i, officer, 'Respond'), officer, 'Resolve', { text: 'Private outcome' });
  const closed = act(act(done, volunteer, 'Issue resolved'), officer, 'Close');
  for (const r of [i, done, closed]) {
    assert.equal(incidentTab(r), 'Confidential');
    assert.equal(present(r, boss, now), null);
  }
});
test('overdue confirmation reaches management after 15 minutes and override needs an audited reason', () => {
  const r = act(
    act(send({ category: 'General assistance', priority: 'Normal' }), lead, 'Respond'),
    lead,
    'Resolve',
    { text: 'Done' },
  );
  const due = now + 900000;
  assert.equal(deadline(r), due);
  assert.equal(present(r, admin, due - 1), null);
  assert.ok(overdue(r, due));
  assert.ok(present(r, admin, due));
  assert.throws(() => act(r, admin, 'Close with override', {}, due));
  assert.throws(() => act(r, lead, 'Close with override', { text: 'Unavailable' }, due));
  const closed = act(
    r,
    admin,
    'Close with override',
    { text: 'Two callback attempts, reporter unreachable' },
    due,
  );
  assert.equal(closed.status, 'Closed');
  assert.equal(closed.timeline.at(-1).by, admin.name);
  assert.match(closed.timeline.at(-1).text, /unreachable/);
  const privateCase = act(
    act(send({ confidential: true, officer: officer.id }), officer, 'Respond'),
    officer,
    'Resolve',
    { text: 'Private' },
  );
  assert.equal(overdue(privateCase, due), false);
  assert.equal(present(privateCase, boss, due), null);
});
test('availability, arrival, location privacy, expiry and handover', () => {
  const duty = coordinate(med, { action: 'Availability', status: 'Busy' }, now);
  const roster = prepare(admin, contacts, [duty], now);
  const input = {
    action: 'Send',
    area: 'hall',
    category: 'Medical emergency',
    priority: 'Critical',
    id: crypto.randomUUID(),
    place: 'Gate',
  };
  assert.equal(create(input, volunteer, defaultSettings, roster.contacts, now).owner, undefined);
  const r = act(send({ direct: true }), med, 'Respond');
  assert.equal(present(r, med, now).canShare, true);
  assert.throws(() => act(r, admin, 'On scene'));
  const data = { action: 'Position', cycle: r.cycle, id: r.id, point: { lat: 9, lng: 38 } };
  assert.throws(() => coordinate(admin, data, now, r));
  const pos = coordinate(med, data, now, r);
  assert.equal(visiblePosition(r, admin, [pos], now).lat, 9);
  assert.equal(visiblePosition(r, volunteer, [pos], now), undefined);
  assert.equal(visiblePosition(r, admin, [pos], now + 45000), undefined);
  assert.equal(visiblePosition(act(r, med, 'On scene'), admin, [pos], now), undefined);
  const moved = act(r, admin, 'Hand over', { text: 'Shift change', target: manager.id }, now + 12000);
  assert.equal(moved.status, 'Submitted');
  assert.equal(moved.ack, undefined);
  assert.equal(present(moved, med, now), null);
  assert.equal(visiblePosition(moved, admin, [pos], now), undefined);
});
test('broadcasts are scoped, event mode is super admin only, notices expire', () => {
  const b = { action: 'Broadcast', message: 'Practice notice', area: hall.id };
  const other = actor('Volunteer', 'Other');
  other.areas = [{ ...hall, id: 'north' }];
  assert.throws(() => coordinate(lead, b, now));
  assert.throws(() => coordinate(admin, { ...b, emergency: true }, now));
  const local = coordinate(admin, b, now);
  const event = coordinate(boss, { ...b, emergency: true }, now);
  assert.equal(prepare(other, [], [local, event], now).notices.length, 1);
  assert.equal(prepare(volunteer, [], [local, event], now).notices.length, 2);
  assert.equal(prepare(volunteer, [], [local, event], now + 1800000).notices.length, 0);
  assert.equal(prepare(volunteer, [], [coordinate(admin, { ...b, end: true }, now)], now).notices.length, 0);
});
test('duplicates ignore other areas, closed reports and confidential cases', () => {
  const i = send(),
    other = send(),
    secret = send({ confidential: true, officer: officer.id });
  assert.deepEqual(
    duplicates(i, [
      i,
      secret,
      other,
      { ...other, status: 'Closed' },
      { ...other, area: { ...hall, id: 'north' } },
      { ...other, created: now + 900001 },
    ]),
    [other],
  );
  assert.equal(deadline(i), now + 60000);
});

const min = 60000;
const team = { ...hall, hasCaptain: true, hasSupervisor: true };
const inTeam = (a) => ({ ...a, areas: [team] });
const [vT, capT, supT] = [volunteer, lead, sup].map(inTeam);
const sees = (i, a, at) => !!present(i, a, at);
test('a captain reports to their supervisor first; admins join on the timer', () => {
  const i = send({ category: 'Equipment failure', priority: 'Medium' }, capT);
  assert.equal(i.recipient, 'Supervisor');
  assert.ok(sees(i, supT, now));
  assert.ok(!sees(i, admin, now + 5 * min - 1));
  assert.ok(sees(i, admin, now + 5 * min));
  assert.ok(!sees(i, boss, now + 10 * min - 1));
  assert.ok(sees(i, boss, now + 10 * min));
  assert.throws(() => send({ category: 'Equipment failure', priority: 'Medium', recipient: 'Admin' }, capT));
  assert.ok(act(i, supT, 'Acknowledge').status === 'Acknowledged');
  // A supervisor of another team never sees it.
  assert.ok(!sees(i, { ...sup, id: 'other', areas: [{ ...team, id: 'elsewhere' }] }, now + 60 * min));
});
test("a captain's critical report reaches the supervisor and admins at once", () => {
  const i = send({}, capT);
  assert.equal(i.recipient, 'Supervisor');
  for (const a of [supT, admin, boss]) assert.ok(sees(i, a, now));
});
test('without a supervisor, a captain still reports to management as before', () => {
  const i = send({ category: 'Equipment failure', priority: 'Medium', recipient: 'Admin' }, { ...lead, areas: [{ ...team, hasSupervisor: false }] });
  assert.equal(i.recipient, 'Admin');
  assert.ok(sees(i, admin, now));
});
test('an unanswered volunteer alert climbs captain, supervisor, admins, super admin', () => {
  for (const [priority, category, s, a, b] of [
    ['High', 'Overcrowding', 0.5, 1, 3],
    ['Medium', 'Long queue', 2, 5, 10],
    ['Normal', 'General assistance', 5, 10, 20],
  ]) {
    const i = send({ category, priority, recipient: 'Zone captain' }, vT);
    assert.ok(sees(i, capT, now), priority);
    assert.ok(!sees(i, supT, now + s * min - 1), priority);
    assert.ok(sees(i, supT, now + s * min), priority);
    assert.ok(!sees(i, admin, now + a * min - 1) && sees(i, admin, now + a * min), priority);
    assert.ok(!sees(i, boss, now + b * min - 1) && sees(i, boss, now + b * min), priority);
  }
});
test('acknowledging restarts the supervisor timer, and a joined supervisor stays in', () => {
  const i = send({ category: 'Long queue', priority: 'Medium', recipient: 'Zone captain' }, vT);
  const ack = act(i, capT, 'Acknowledge', {}, now + min);
  assert.ok(!sees(ack, supT, now + 6 * min));
  assert.ok(sees(ack, supT, now + 7 * min));
  const noted = act(ack, capT, 'Message', { text: 'On it' }, now + 7 * min);
  assert.equal(noted.supervised, true);
  assert.ok(supervisorJoined(noted, now + 7 * min));
});
test('a team without a supervisor skips that step', () => {
  const area = { ...team, hasSupervisor: false };
  const i = send({ category: 'Long queue', priority: 'Medium', recipient: 'Zone captain' }, { ...volunteer, areas: [area] });
  assert.ok(!sees(i, { ...sup, areas: [area] }, now + 4 * min));
  assert.deepEqual(ladder(i, now).map((r) => r.label), ['Zone captains', 'Admins', 'Super admin']);
});
test('the ladder shows who has it now and who joins next, using the real rules', () => {
  const i = send({ category: 'Long queue', priority: 'Medium', recipient: 'Zone captain' }, vT);
  assert.deepEqual(
    ladder(i, now).map((r) => [r.label, r.state, r.at && (r.at - now) / min]),
    [
      ['Zone captains', 'now', undefined],
      ['Supervisors', 'next', 2],
      ['Admins', 'later', 5],
      ['Super admin', 'later', 10],
    ],
  );
  assert.deepEqual(
    ladder(i, now + 3 * min).map((r) => r.state),
    ['now', 'now', 'next', 'later'],
  );
  const cap = send({ category: 'Equipment failure', priority: 'Medium' }, capT);
  assert.deepEqual(ladder(cap, now).map((r) => r.label), ['Supervisors', 'Admins', 'Super admin']);
  assert.deepEqual(ladder(act(i, vT, 'Cancel', { text: 'x' }), now), []);
});
test('the reporter hears about acknowledgement, a responder and a fix, only once each', () => {
  const i = send({ category: 'Long queue', priority: 'Medium', recipient: 'Zone captain' }, vT);
  assert.equal(reporterNotice(i, now), undefined);
  const ack = act(i, capT, 'Acknowledge', {}, now + min);
  const n = reporterNotice(ack, now + min);
  assert.equal(n.person, 'Abebe');
  assert.match(n.text, /^Zone captain acknowledged your alert ALT-/);
  assert.equal(reporterNotice(ack, now + 12 * min), undefined);
  const going = act(ack, capT, 'Respond', {}, now + 2 * min);
  assert.match(reporterNotice(going, now + 2 * min).text, /is on the way/);
  assert.notEqual(reporterNotice(going, now + 2 * min).id, n.id);
  const fixed = act(going, capT, 'Resolve', { text: 'Done' }, now + 3 * min);
  assert.match(reporterNotice(fixed, now + 3 * min).text, /Please confirm/);
  const confirmed = act(fixed, vT, 'Issue resolved', {}, now + 4 * min);
  assert.equal(reporterNotice(confirmed, now + 4 * min), undefined);
  const secret = send({ category: 'Sexual harassment', priority: 'High', officer: officer.id }, vT);
  const seen = act(secret, officer, 'Acknowledge', {}, now + min);
  assert.equal(reporterNotice(seen, now + min).text, 'Your private report has an update. Open the CPHIA app.');
});
