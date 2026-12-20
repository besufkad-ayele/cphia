// Zone rules and the review workflow on an in-memory store. No database, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TrackingStore } from '../app/lib/tracking/store';
import { evaluate, type Zone, type ZoneChange } from '../app/lib/tracking/model';
import {
  checkZones,
  endOfDay,
  eventDay,
  offPosting,
  overlaps,
  overlapWarnings,
  proposalKind,
  reviewQueue,
  reviewStep,
  validDay,
  visibleZone,
  within,
  zoneState,
  type ZoneActor,
} from '../app/lib/tracking/zones';
import { zoneAction } from '../app/lib/tracking/zone-actions';

class Memory extends TrackingStore {
  data = new Map<string, Map<string, unknown>>();
  entries<T>(kind: string) {
    return [...(this.data.get(kind) ?? new Map())] as [string, T][];
  }
  get<T>(kind: string, key: string) {
    return this.data.get(kind)?.get(key) as T | undefined;
  }
  protected write(kind: string, key: string, value?: unknown) {
    if (!this.data.has(kind)) this.data.set(kind, new Map());
    if (value === undefined) this.data.get(kind)!.delete(key);
    else this.data.get(kind)!.set(key, structuredClone(value));
  }
  transaction<T>(fn: () => T) {
    return fn();
  }
  protected prune() {}
}

const centre = { lat: 9.0240862, lng: 38.851157 };
const at = (east: number, north: number) => ({ lat: centre.lat + north / 111195, lng: centre.lng + east / 109820 });
const circle = (id: string, east: number, north: number, radius: number, extra: Partial<Zone> = {}): Zone => ({
  id, team: 'gate', name: id, points: [at(east, north)], radius, version: 1, ...extra,
});
const square = (half: number) => [at(-half, -half), at(half, -half), at(half, half), at(-half, half)];

const admin: ZoneActor = { person: 'a:admin', teams: null, captain: false, manage: true };
const supervisor: ZoneActor = { person: 'a:sup', teams: ['gate'], captain: false, manage: false };
const captain: ZoneActor = { person: 'a:cap', teams: ['gate'], captain: true, manage: false };
const otherCaptain: ZoneActor = { person: 'a:cap2', teams: ['gate'], captain: true, manage: false };
const outsider: ZoneActor = { person: 'a:sup2', teams: ['hall'], captain: false, manage: false };

test('containment, overlap and geometry for circles and polygons', () => {
  const parent = circle('parent', 0, 0, 100);
  assert.ok(within(circle('a', 20, 0, 50), parent));
  assert.ok(!within(circle('b', 70, 0, 50), parent), 'crosses the parent edge');
  const box: Zone = { ...parent, id: 'box', points: square(100), radius: 10 };
  assert.ok(within(circle('c', 0, 0, 60), box));
  assert.ok(!within(circle('d', 80, 0, 40), box));
  assert.ok(within({ ...parent, id: 'small', points: square(40), radius: 10 }, parent));
  assert.ok(!within({ ...parent, id: 'big', points: square(90), radius: 10 }, parent), 'corners outside the circle');
  // A concave parent: a child whose corners are inside but whose edge crosses the notch.
  const notch: Zone = { ...parent, id: 'notch', radius: 10, points: [at(-100, -100), at(100, -100), at(100, 100), at(0, 0), at(-100, 100)] };
  assert.ok(!within({ ...parent, id: 'across', radius: 10, points: [at(-60, 40), at(60, 40), at(60, 60), at(-60, 60)] }, notch));
  assert.ok(overlaps(circle('x', 0, 0, 50), circle('y', 90, 0, 50)));
  assert.ok(!overlaps(circle('x', 0, 0, 50), circle('y', 110, 0, 50)));
  assert.ok(overlaps(box, circle('edge', 120, 0, 30)));
  assert.ok(!overlaps(box, circle('far', 200, 0, 30)));
});

test('expiry follows the Addis Ababa calendar day and needs no write', () => {
  const now = Date.parse('2026-12-19T23:30:00+03:00');
  assert.equal(eventDay(now), '2026-12-19');
  assert.equal(endOfDay('2026-12-19'), Date.parse('2026-12-20T00:00:00+03:00'));
  assert.ok(validDay('2026-12-19', now));
  assert.ok(validDay('2027-01-18', now));
  assert.ok(!validDay('2027-01-19', now), 'more than 30 days ahead');
  assert.ok(!validDay('2026-12-18', now), 'already over');
  assert.ok(!validDay('2026-02-30', now));
  const sub = circle('s', 0, 0, 20, { kind: 'sub', status: 'active', expires: endOfDay('2026-12-19') });
  assert.equal(zoneState(sub, now), 'active');
  assert.equal(zoneState(sub, now + 31 * 60000), 'expired');
  assert.equal(zoneState(circle('legacy', 0, 0, 20), now), 'active', 'zones saved before this feature stay active');
});

test('only active boundaries decide Inside and Outside', () => {
  const now = Date.now();
  const zones = [
    circle('boundary', 0, 0, 30),
    circle('sub', 100, 0, 30, { kind: 'sub', status: 'active', parent: 'boundary', captain: 'a:cap', expires: now + 3600000 }),
    circle('proposal', 200, 0, 30, { status: 'proposed' }),
    circle('off', 300, 0, 30, { status: 'inactive' }),
  ];
  assert.deepEqual(checkZones(zones, 'gate', now).map((z) => z.id), ['boundary']);
  const fix = (east: number) => ({ ...at(east, 0), accuracy: 5, captured: now });
  for (const east of [100, 200, 300]) assert.equal(evaluate(fix(east), checkZones(zones, 'gate', now), 100).result, 'Outside');
  assert.equal(evaluate(fix(0), checkZones(zones, 'gate', now), 100).result, 'Inside');
});

test('posting indicator applies only to the captain and only inside the space', () => {
  const now = Date.now();
  const zones = [
    circle('space', 0, 0, 100, { status: 'active' }),
    circle('post', 50, 0, 20, { kind: 'sub', status: 'active', parent: 'space', captain: 'a:cap', expires: now + 3600000 }),
  ];
  const fix = (east: number) => at(east, 0);
  assert.equal(offPosting(fix(50), zones, 'gate', 'a:cap', now), false, 'at the posting');
  assert.equal(offPosting(fix(-50), zones, 'gate', 'a:cap', now), true, 'inside the space, away from the posting');
  assert.equal(offPosting(fix(300), zones, 'gate', 'a:cap', now), false, 'outside the space is the normal Outside flow');
  assert.equal(offPosting(fix(-50), zones, 'gate', 'a:cap2', now), false, 'another captain has no posting');
  assert.equal(offPosting(fix(-50), zones, 'gate', 'a:cap', now + 7200000), false, 'expired posting');
  assert.equal(offPosting(fix(-50), [{ ...zones[0], status: 'inactive' }, zones[1]], 'gate', 'a:cap', now), false, 'parent off');
});

test('who proposes, reviews and sees each zone', () => {
  const now = Date.now();
  assert.equal(proposalKind(admin), null);
  assert.equal(proposalKind(supervisor), 'boundary');
  assert.equal(proposalKind(captain), 'sub');
  const sub = circle('s', 0, 0, 20, { kind: 'sub', status: 'proposed', proposer: 'a:cap', captain: 'a:cap', parent: 'b' });
  assert.equal(reviewStep(supervisor, sub, now), 'endorse');
  assert.equal(reviewStep(admin, sub, now), 'approve', 'admins may override the supervisor step');
  assert.equal(reviewStep(captain, sub, now), null, 'never your own');
  assert.equal(reviewStep(otherCaptain, sub, now), null);
  assert.equal(reviewStep(outsider, sub, now), null, 'another team');
  const endorsed = { ...sub, status: 'endorsed' as const };
  assert.equal(reviewStep(supervisor, endorsed, now), null);
  assert.equal(reviewStep(admin, endorsed, now), 'approve');
  const boundary = circle('p', 0, 0, 50, { status: 'proposed', proposer: 'a:sup' });
  assert.equal(reviewStep(supervisor, boundary, now), null);
  assert.equal(reviewStep({ ...supervisor, person: 'a:co' }, boundary, now), null, 'supervisors only propose boundaries');
  assert.equal(reviewStep(admin, boundary, now), 'approve');
  assert.equal(reviewStep({ ...admin, person: 'a:sup' }, boundary, now), null, 'a proposer who later gets desk access');
  assert.ok(visibleZone(supervisor, sub, now));
  assert.ok(visibleZone(captain, sub, now));
  assert.ok(!visibleZone(otherCaptain, sub, now), "another captain's proposal");
  assert.ok(!visibleZone(otherCaptain, boundary, now), "a supervisor's pending boundary");
  assert.ok(!visibleZone(outsider, sub, now));
  assert.equal(reviewQueue(supervisor, [sub, endorsed, boundary], now).length, 1);
  assert.equal(reviewQueue(admin, [sub, endorsed, boundary], now).length, 3);
});

test('captain sub-zone: supervisor endorses, admin approves, history is complete', () => {
  const store = new Memory();
  const now = Date.now();
  const spaces = new Set(['gate', 'hall']);
  const act = (who: ZoneActor, action: string, body: Record<string, unknown>) => zoneAction(store, who, action, body, now, spaces);
  // Admin creates a boundary for a space with no running shift: pre-event setup.
  let r = act(admin, 'zone', { zone: { name: 'Gate', team: 'gate', points: [at(0, 0)], radius: 100 } });
  assert.equal(r.status, 200, String(r.body.message));
  const parent = store.all<Zone>('zone')[0];
  assert.equal(parent.kind, 'boundary');
  assert.equal(act(admin, 'zone', { zone: { name: 'X', team: 'closed-space', points: [at(0, 0)], radius: 50 } }).status, 400);

  const draft = { name: 'Door 3', team: 'gate', points: [at(30, 0)], radius: 25, parent: parent.id };
  assert.equal(act(captain, 'proposeZone', { zone: { ...draft, points: [at(90, 0)] } }).status, 400, 'outside the parent');
  assert.equal(act(captain, 'proposeZone', { zone: { ...draft, team: 'hall' } }).status, 403, 'not their space');
  assert.equal(act(captain, 'proposeZone', { zone: { ...draft, day: '2020-01-01' } }).status, 400);
  assert.equal(act(admin, 'proposeZone', { zone: draft }).status, 403);
  r = act(captain, 'proposeZone', { zone: draft });
  assert.equal(r.status, 200, String(r.body.message));
  assert.deepEqual(r.notices.map((n) => n.to), ['supervisors']);
  const id = String(r.body.id);
  let sub = store.get<Zone>('zone', id)!;
  assert.equal(sub.status, 'proposed');
  assert.equal(sub.captain, 'a:cap');
  assert.equal(sub.expires, endOfDay(eventDay(now)));

  assert.equal(act(captain, 'reviewZone', { zoneId: id, version: 1, decision: 'approve' }).status, 403, 'own proposal');
  assert.equal(act(outsider, 'reviewZone', { zoneId: id, version: 1, decision: 'approve' }).status, 404);
  assert.equal(act(supervisor, 'reviewZone', { zoneId: id, version: 0, decision: 'approve' }).status, 409, 'stale version');
  r = act(supervisor, 'reviewZone', { zoneId: id, version: 1, decision: 'approve' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.notices.map((n) => n.to).sort(), ['admins', 'person']);
  sub = store.get<Zone>('zone', id)!;
  assert.equal(sub.status, 'endorsed');
  assert.equal(act(supervisor, 'reviewZone', { zoneId: id, version: 2, decision: 'approve' }).status, 403, 'admin step');
  assert.equal(act(admin, 'reviewZone', { zoneId: id, version: 2, decision: 'reject', note: '' }).status, 400, 'reason needed');
  r = act(admin, 'reviewZone', { zoneId: id, version: 2, decision: 'approve' });
  assert.equal(r.status, 200);
  sub = store.get<Zone>('zone', id)!;
  assert.equal(sub.status, 'active');
  assert.deepEqual(sub.reviews!.map((x) => [x.role, x.decision]), [['Supervisor', 'endorsed'], ['Admin', 'approved']]);
  // The sub-zone never becomes a check boundary.
  assert.deepEqual(checkZones(store.all<Zone>('zone'), 'gate', now).map((z) => z.id), [parent.id]);

  // The parent cannot be removed or moved while it holds a sub-zone.
  assert.equal(act(admin, 'deleteZone', { zoneId: parent.id, version: 1 }).status, 409);
  assert.equal(act(admin, 'zone', { zone: { ...parent, team: 'hall' } }).status, 409);
  // Switching the sub-zone off and on again.
  assert.equal(act(admin, 'zoneActive', { zoneId: id, version: 3, active: false }).status, 200);
  assert.equal(act(admin, 'zoneActive', { zoneId: parent.id, version: 1, active: false }).status, 200);
  assert.equal(act(admin, 'zoneActive', { zoneId: id, version: 4, active: true }).status, 409, 'parent is off');

  const history = store.all<ZoneChange>('zoneChange').map((c) => c.action);
  assert.deepEqual(history.sort(), ['Approved', 'Created', 'Deactivated', 'Deactivated', 'Endorsed', 'Proposed']);
});

test('supervisor boundary proposals, replacements, rejection and withdrawal', () => {
  const store = new Memory();
  let now = Date.now();
  const spaces = new Set(['gate']);
  const act = (who: ZoneActor, action: string, body: Record<string, unknown>) => zoneAction(store, who, action, body, now, spaces);
  act(admin, 'zone', { zone: { name: 'Gate', team: 'gate', points: [at(0, 0)], radius: 100 } });
  const gate = store.all<Zone>('zone')[0];
  assert.equal(act(captain, 'proposeZone', { zone: { name: 'Big', team: 'gate', points: [at(0, 0)], radius: 80 } }).status, 400, 'captains need a parent');

  // A new boundary overlapping the existing one: warned, still allowed.
  let r = act(supervisor, 'proposeZone', { zone: { name: 'Queue', team: 'gate', points: [at(150, 0)], radius: 80 } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.warnings, ['Overlaps Gate']);
  assert.deepEqual(r.notices.map((n) => n.to), ['admins']);
  const queue = String(r.body.id);
  assert.equal(checkZones(store.all<Zone>('zone'), 'gate', now).length, 1, 'pending proposals never count');
  assert.equal(act(admin, 'zone', { zone: { ...store.get<Zone>('zone', queue)!, name: 'Edited' } }).status, 409, 'proposals are decided, not edited');
  r = act(admin, 'reviewZone', { zoneId: queue, version: 1, decision: 'reject', note: 'Use the east entrance' });
  assert.equal(r.status, 200);
  assert.equal(store.get<Zone>('zone', queue)!.status, 'rejected');
  assert.ok(visibleZone(supervisor, store.get<Zone>('zone', queue)!, now), 'the proposer sees the reason');

  // A replacement proposal applies its shape to the existing zone when approved.
  r = act(supervisor, 'proposeZone', { zone: { name: 'Gate (wider)', team: 'gate', points: [at(0, 0)], radius: 120, replaces: gate.id } });
  assert.equal(r.status, 200);
  const wider = String(r.body.id);
  r = act(admin, 'reviewZone', { zoneId: wider, version: 1, decision: 'approve' });
  assert.equal(r.status, 200, String(r.body.message));
  assert.equal(store.get<Zone>('zone', gate.id)!.radius, 120);
  assert.equal(store.get<Zone>('zone', gate.id)!.version, 2);
  assert.equal(store.get<Zone>('zone', wider)!.status, 'approved');

  // A replacement made stale by a later edit cannot be approved.
  r = act(supervisor, 'proposeZone', { zone: { name: 'Gate', team: 'gate', points: [at(0, 0)], radius: 90, replaces: gate.id } });
  const stale = String(r.body.id);
  act(admin, 'zone', { zone: { ...store.get<Zone>('zone', gate.id)!, radius: 110 } });
  assert.equal(act(admin, 'reviewZone', { zoneId: stale, version: 1, decision: 'approve' }).status, 409);

  // Withdrawal by the proposer only.
  r = act(supervisor, 'proposeZone', { zone: { name: 'Later', team: 'gate', points: [at(0, 300)], radius: 40 } });
  const later = String(r.body.id);
  assert.equal(act({ ...supervisor, person: 'a:co' }, 'withdrawZone', { zoneId: later, version: 1 }).status, 403);
  assert.equal(act(supervisor, 'withdrawZone', { zoneId: later, version: 1 }).status, 200);

  // A week later, closed proposals leave the live store after the next change.
  now += 8 * 86400000;
  act(admin, 'zone', { zone: { name: 'Other', team: 'gate', points: [at(0, -400)], radius: 40 } });
  const left = store.all<Zone>('zone').map((z) => z.status ?? 'active');
  assert.ok(!left.includes('rejected') && !left.includes('withdrawn') && !left.includes('approved'));
  assert.ok(store.all<ZoneChange>('zoneChange').length >= 9, 'history still records every step');
});

test('proposal limits and overlap warnings between sub-zones', () => {
  const store = new Memory();
  const now = Date.now();
  const spaces = new Set(['gate']);
  const act = (who: ZoneActor, action: string, body: Record<string, unknown>) => zoneAction(store, who, action, body, now, spaces);
  act(admin, 'zone', { zone: { name: 'Gate', team: 'gate', points: [at(0, 0)], radius: 500 } });
  const parent = store.all<Zone>('zone')[0].id;
  const first = act(captain, 'proposeZone', { zone: { name: 'A', team: 'gate', points: [at(0, 0)], radius: 40, parent } });
  const second = act(otherCaptain, 'proposeZone', { zone: { name: 'B', team: 'gate', points: [at(50, 0)], radius: 40, parent } });
  assert.deepEqual(second.body.warnings, ['Overlaps A']);
  assert.equal(overlapWarnings(store.get<Zone>('zone', String(first.body.id))!, store.all<Zone>('zone'), now).length, 1);
  for (let i = 0; i < 19; i++)
    assert.equal(act(captain, 'proposeZone', { zone: { name: 'P' + i, team: 'gate', points: [at(-300 + i * 30, 300)], radius: 10, parent } }).status, 200);
  assert.equal(act(captain, 'proposeZone', { zone: { name: 'Too many', team: 'gate', points: [at(0, -300)], radius: 10, parent } }).status, 429);
});

test('indoor allowance turns a near-miss into Uncertain, never a far one', () => {
  const now = Date.now();
  const hall = circle('hall', 0, 0, 50, { indoor: 40 });
  const open = circle('open', 0, 0, 50);
  const fix = (east: number) => ({ ...at(east, 0), accuracy: 10, captured: now });
  assert.equal(evaluate(fix(80), [hall], 100).result, 'Uncertain', '30 m outside an indoor hall');
  assert.equal(evaluate(fix(80), [open], 100).result, 'Outside', 'same reading, outdoor zone');
  assert.equal(evaluate(fix(120), [hall], 100).result, 'Outside', '70 m out is beyond the allowance');
  assert.equal(evaluate(fix(10), [hall], 100).result, 'Inside');
  const store = new Memory();
  const r = zoneAction(store, admin, 'zone', { zone: { name: 'Hall', team: 'gate', points: [at(0, 0)], radius: 50, indoor: 40 } }, now, new Set(['gate']));
  assert.equal(r.status, 200);
  assert.equal(store.all<Zone>('zone')[0].indoor, 40);
  assert.throws(() => zoneAction(store, admin, 'zone', { zone: { name: 'X', team: 'gate', points: [at(0, 0)], radius: 50, indoor: 500 } }, now, new Set(['gate'])), 'allowance is capped at 150 m');
});
