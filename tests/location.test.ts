import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  defaults,
  minute,
  shiftTime,
  makeCheck,
  evaluate,
  visibleTo,
  type Member,
  type Check,
} from '../app/lib/tracking/model';
import { Store, openStore } from '../app/lib/tracking/store';
import { notices } from '../app/lib/tracking/notify';
const start = Date.now() - 100;
const member: Member = {
  person: 'v:1',
  id: 'day:v:1',
  role: 'Volunteer',
  name: 'Test',
  team: 't1',
  space: 'Gate',
  venue: 'Hall',
  code: 'DEMO',
  shift: 'AM',
  sector: 'Events',
  start,
  end: start + 8 * 60 * minute,
  duty: 'On duty',
};
const fix = { lat: 9, lng: 38, accuracy: 12, captured: start };
const t = (n: number) => start + n * minute;
function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('create table entries(kind text,key text,value text,updated integer,primary key(kind,key))');
  const store = new Store(db);
  store.put('member', member.id, member);
  return store;
}
test('00:30 to 02:00 Addis and overnight shifts', () => {
  const { start, end } = shiftTime('2026-12-13', '23:30:00', '02:00:00');
  assert.equal(new Date(start).toISOString(), '2026-12-13T20:30:00.000Z');
  assert.equal(end - start, 150 * minute);
});
test('120 minute cadence independent of late arrival and duplicated ticks', () => {
  const s = setup();
  const initial = s.tick(t(15))[0].pending!;
  s.record(member, initial, { ...fix, captured: t(15) }, t(15));
  assert.equal(s.tick(t(119))[0].pending, undefined);
  assert.equal(s.tick(t(120))[0].pending?.due, t(120));
  s.tick(t(120));
  assert.equal(s.all('check').length, 2);
  assert.equal(s.tick(member.end).length, 0);
});
test('5 and 10 minute reminders, 20 minute flag, 30 minute escalation, zero attendance writes', () => {
  const s = setup();
  const lead = { ...member, person: 'a:1', id: 'day:a:1', role: 'Supervisor' as const };
  s.put('member', lead.id, lead);
  for (const [i, n] of [0, 5, 10, 20, 30].entries()) {
    const rows = s.tick(t(n)),
      tasks = notices(rows, t(n));
    assert.equal(
      tasks.some((x) => x.person === 'v:1' && x.id.endsWith(':' + i)),
      i < 4,
    );
    if (i === 3) assert.equal(rows[0].status, 'Missed');
    if (i === 4) {
      assert.equal(rows[0].status, 'Escalated');
      assert(tasks.some((x) => x.person === lead.person && x.id.includes('escalate')));
    }
  }
  assert.equal(s.all('attendance').length, 0);
});
test('circle, polygon, edge uncertainty, weak GPS and no boundaries', () => {
  const circle = { id: 'a', team: 'gate', name: 'Gate', points: [fix], radius: 100 };
  assert.equal(evaluate(fix, [circle], 100).result, 'Inside');
  assert.equal(evaluate({ ...fix, lat: 9.0009 }, [circle], 100).result, 'Uncertain');
  assert.equal(evaluate({ ...fix, lat: 9.01 }, [circle], 100).result, 'Outside');
  const polygon = {
    ...circle,
    points: [
      { lat: 8.99, lng: 37.99 },
      { lat: 9.01, lng: 37.99 },
      { lat: 9.01, lng: 38.01 },
      { lat: 8.99, lng: 38.01 },
    ],
  };
  assert.equal(evaluate(fix, [polygon], 100).result, 'Inside');
  assert.equal(evaluate({ ...fix, lat: 9.02 }, [polygon], 100).result, 'Outside');
  assert.equal(evaluate({ ...fix, accuracy: 130 }, [polygon], 100).result, 'Uncertain');
  assert.equal(evaluate(fix, [], 100).result, 'No boundary');
});
test('scope isolates captains, supervisors and volunteers', () => {
  assert(!visibleTo(member, 'a:1', ['another'], false));
  assert(visibleTo(member, 'a:1', ['t1'], true));
  assert(!visibleTo({ ...member, role: 'Supervisor' }, 'a:1', ['t1'], true));
  assert(visibleTo({ ...member, role: 'Zone captain' }, 'a:1', ['t1'], false));
  assert(!visibleTo(member, 'v:2', [], false));
  assert(visibleTo(member, 'v:1', [], false));
});
test('duplicate, stale and after-shift responses refused; scheduled check needs explicit acknowledgement', () => {
  const s = setup(),
    c = s.tick(start)[0].pending!;
  assert.throws(() => s.record(member, c, fix, t(6)));
  assert.throws(() => s.record(member, c, { ...fix, captured: member.end }, member.end));
  s.record(member, s.create(member, 'Foreground', start), fix, start);
  assert.equal(s.tick(t(1))[0].status, 'Pending');
  const updated = s.record(member, c, fix, t(2));
  assert.equal(updated.delayed, true);
  assert.throws(() => s.record(member, updated, fix, t(2)));
});
test('withdrawal hides coordinates, break pauses, checkout ends checks', () => {
  const s = setup(),
    c = s.tick(start)[0].pending!;
  s.record(member, c, fix, start);
  s.put('consent', member.id, false);
  assert(!s.tick(t(1))[0].last);
  s.setDuty(member, 'Break', t(2));
  assert(!s.tick(t(125))[0].pending);
  s.setDuty(member, 'Checked out', t(127));
  assert.equal(s.tick(t(130)).length, 0);
});
test('sample setup is persistent, idempotent and rolls back failed writes', () => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'sample-checks-'));
  try {
    process.chdir(dir);
    const db = openStore(),
      s = new Store(db);
    s.seed(start);
    s.seed(start);
    assert.equal(s.tick(start).length, 8);
    assert.throws(() =>
      s.transaction(() => {
        s.put('test', 'test', 1);
        throw Error();
      }),
    );
    assert(!s.get('test', 'test'));
    db.close();
    const second = openStore();
    assert.equal(new Store(second).members().length, 8);
    second.close();
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a manual check close to the scheduled time keeps its original deadline', () => {
  const s = setup();
  const c = s.tick(start)[0].pending!;
  s.record(member, c, fix, start);
  const manual = s.create(member, 'Manual', t(115));
  assert.equal(s.tick(t(120))[0].pending?.id, manual.id);
  assert.equal(s.tick(t(135))[0].status, 'Missed');
  assert.equal(s.tick(t(145))[0].status, 'Escalated');
});
test('sample API requires signed floor access and never accepts a supplied GPS position', async () => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'location-api-'));
  const { NextRequest } = await import('next/server');
  const { signAdminJwt, ADMIN_SESSION_COOKIE } = await import('../app/lib/admin/session');
  const { GET, POST } = await import('../app/api/tracking/route');
  const saved = process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SESSION_SECRET = crypto.randomUUID();
  try {
    process.chdir(dir);
    const url = 'http://localhost/api/tracking?view=desk';
    assert.equal((await GET(new NextRequest(url))).status, 403);
    const admin = {
      id: 'test',
      email: 'demo@example.invalid',
      role: 'admin' as const,
      roleKey: 'admin',
      fullName: 'Demo admin',
      sessionVersion: 0,
      sessionId: 'test',
      permissions: ['attendance' as const],
    };
    const headers = {
      'content-type': 'application/json',
      cookie: ADMIN_SESSION_COOKIE + '=' + (await signAdminJwt(admin)),
    };
    assert.equal((await GET(new NextRequest(url, { headers }))).status, 403);
    headers.cookie = ADMIN_SESSION_COOKIE + '=' + (await signAdminJwt({ ...admin, permissions: ['floor'] }));
    const send = (data: unknown) =>
      POST(new NextRequest(url, { method: 'POST', headers, body: JSON.stringify(data) }));
    const board = async () => await (await GET(new NextRequest(url, { headers }))).json();
    const d = await board();
    assert(d.sample);
    assert.equal(d.rows.length, 8);
    const target = {action:'target',team:'gate',required:10};
    assert.equal((await send({...target,team:'unknown'})).status,403);
    assert.equal((await send({...target,required:-1})).status,400);
    assert.equal((await send(target)).status,200);
    assert.equal((await board()).targets.gate,10);
    const summary = await (await GET(new NextRequest(url+'&summary=1',{headers}))).json();
    assert.deepEqual(Object.keys(summary),['issues']);
    assert(summary.issues.some((issue:string)=>issue.includes('Short by')));
    assert.equal((await send({...target,required:null})).status,200);
    assert.equal((await board()).targets.gate,undefined);
    const initial = { ...d.zones[0], id: '', color: '#aabbcc', name: 'Test boundary' };
    const saveZone = (zone: unknown) => send({ action: 'zone', zone });
    assert.equal((await saveZone({ ...initial, radius: 5 })).status, 400);
    assert.equal((await saveZone({ ...initial, color: 'invalid' })).status, 400);
    assert.equal((await saveZone(initial)).status, 200);
    const created = (await board()).zones.find((z: { name: string }) => z.name === initial.name);
    const zoneId = created.id;
    assert.equal(created.color, initial.color);
    assert.equal((await saveZone({ ...created, radius: 121 })).status, 200);
    assert.equal((await saveZone(created)).status, 409);
    const lock = (locked: boolean, version: number) => send({ action: 'lockZone', zoneId, locked, version });
    assert.equal((await lock(true, 2)).status, 200);
    assert.equal((await saveZone({ ...created, version: 3 })).status, 409);
    assert.equal((await send({ action: 'deleteZone', zoneId, version: 3 })).status, 409);
    assert.equal((await lock(false, 3)).status, 200);
    assert.equal((await send({ action: 'deleteZone', zoneId, version: 4 })).status, 200);
    const zoneHistory = await (await GET(new NextRequest(url + '&history=1', { headers }))).json();
    assert.equal(zoneHistory.zoneChanges.length, 5);
    const edit = zoneHistory.zoneChanges.find((e: { action: string }) => e.action === 'Edited');
    assert.equal(edit.before.id, zoneId);
    assert.equal(edit.after.radius, 121);
    assert.equal(edit.actor, 'demo-operator');
    assert.equal((await board()).zones.length, d.zones.length);
    const id = d.rows[0].id;
    const { GET: events } = await import('../app/api/tracking/events/route');
    const endpoint = 'http://localhost/api/tracking/events';
    assert.equal((await events(new NextRequest(endpoint))).status, 403);
    const feed = await events(new NextRequest(endpoint, { headers }));
    const reader = feed.body!.getReader();
    try {
      const decoder = new TextDecoder();
      assert.match(decoder.decode((await reader.read()).value), /data: ready/);
      assert.equal((await send({ action: 'request', ids: [id] })).status, 200);
      assert.equal(decoder.decode((await reader.read()).value), 'data: changed\n\n');
    } finally {
      await reader.cancel();
    }
    const check = (await board()).rows[0].pending.id;
    const payload = {
      action: 'share',
      id,
      check,
      consent: true,
      fix: { lat: 0, lng: 0, accuracy: 1, captured: Date.now() },
    };
    assert.equal((await send(payload)).status, 200);
    assert.equal((await send(payload)).status, 409);
    assert.notEqual((await board()).rows[0].last.fix.lat, 0);
    assert.equal((await send({ action: 'settings', settings: { ...defaults, deadline: 1 } })).status, 400);
    assert.equal((await send({ action: 'review', check, note: 'In-person check' })).status, 200);
    const history = await (await GET(new NextRequest(url + '&history=1', { headers }))).json();
    assert.equal(history.history.find((c: Check) => c.id === check).review, 'In-person check');
    assert(!history.history.some((c: Check) => c.fix));
    const register = { action: 'registerDemo', names: ['Test Volunteer', 'Test Captain', 'Test Supervisor'] };
    assert.equal((await send(register)).status, 200);
    assert.equal((await send(register)).status, 409);
    const roster = (await board()).rows.filter((r: Member) => r.team === 'aicc-practice');
    assert.equal(roster.length, 3);
    const person = roster[0];
    const subject = { id: person.id, check: person.pending.id };
    assert.equal((await send({ ...subject, action: 'raiseCheck' })).status, 200);
    assert.equal((await send({ action: 'seen' })).status, 200);
    const flagged = await board();
    assert(flagged.seen.some((k: string) => k.includes(person.id)));
    assert.equal(flagged.rows.find((r: Member) => r.id === person.id).status, 'Escalated');
    assert.equal((await send({ ...subject, action: 'verifyPhysical' })).status, 200);
    assert.equal((await send({ ...subject, action: 'verifyPhysical' })).status, 409);
    const verified = (await board()).rows.find((r: Member) => r.id === person.id);
    assert.equal(verified.status, 'Verified in person');
    assert(!verified.pending && !verified.last);
    const presets = [{ name: 'Gate', space: 'Welcome desk' }];
    assert.equal((await send({ action: 'presets', presets })).status, 200);
    assert.deepEqual((await board()).presets, presets);
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
    if (saved === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = saved;
  }
});

test('AICC demo points are on the venue map and simulated movement leaves GPS history intact', async () => {
  const { AICC, participantPoint, demoPoint, teamCenter, sampleRadius } = await import(
    '../app/lib/tracking/venue'
  );
  assert.deepEqual(AICC, { lat: 9.0240862, lng: 38.851157 });
  for (let i = 0; i < 8; i++) {
    const team = i < 5 ? 'gate' : 'hall',
      person = 'sample-' + i;
    const p = participantPoint(person, team, i === 3),
      before = { ...p };
    const zone = { id: team, name: team, team, radius: sampleRadius, points: [teamCenter(team)] };
    for (const seconds of [0, 5, 30, 75]) {
      const q = demoPoint(p, person, seconds);
      assert.equal(
        evaluate({ ...q, accuracy: 12, captured: start }, [zone], 100).result,
        i === 3 ? 'Outside' : 'Inside',
      );
      assert(Math.abs(q.lat - AICC.lat) < 0.001 && Math.abs(q.lng - AICC.lng) < 0.0012);
    }
    assert.deepEqual(p, before);
  }
});

test('zone geometry measures and moves boundaries and rejects crossed edges', async () => {
  const { measure, moveZone, validPolygon, zoneColor } = await import('../app/lib/tracking/geometry');
  const a = { lat: 9, lng: 38 },
    b = { lat: 9.001, lng: 38 },
    c = { lat: 9.001, lng: 38.001 },
    d = { lat: 9, lng: 38.001 };
  const zone = { id: 'test', team: 'a', name: 'a', points: [a, b, c, d], radius: 50 };
  assert.notEqual(zoneColor({ ...zone, team: 'gate' }), zoneColor({ ...zone, team: 'hall' }));
  assert(validPolygon(zone));
  assert(!validPolygon({ ...zone, points: [a, c, b, d] }));
  assert(!validPolygon({ ...zone, points: [a, b, b] }));
  assert.equal(Math.round(measure(zone).perimeter), 442);
  assert.equal(Math.round(measure({ ...zone, points: [a] }).area), 7854);
  const moved = moveZone(zone, a, d);
  assert.deepEqual(moved.points[0], d);
  assert.deepEqual(zone.points[0], a);
  assert(Math.abs(measure(zone).area - measure(moved).area) < 0.01);
});

test('in-person requests and escalations follow the team hierarchy and request eligibility', async () => {
  const { canRequest } = await import('../app/lib/tracking/model');
  const s = setup();
  const row = s.tick(start)[0];
  row.pending!.inPerson = true;
  const lead = { ...row, person: 'a:sup', id: 's', role: 'Supervisor' as const, pending: undefined };
  const captain = { ...lead, person: 'a:cap', id: 'c', role: 'Zone captain' as const };
  const other = { ...lead, person: 'a:other', team: 'another' };
  const tasks = notices([row, lead, captain, other], start);
  assert.deepEqual(
    tasks.filter((t) => t.id.includes(':assist:')).map((t) => t.person),
    ['a:sup', 'a:cap'],
  );
  assert.equal(canRequest(row, start), false);
  assert.equal(canRequest(row, t(30)), true);
  assert.equal(canRequest({ ...row, consent: false }, t(30)), false);
  assert.equal(canRequest({ ...row, duty: 'Break' }, t(30)), false);
  assert.equal(notices([{ ...row, role: 'Zone captain' }, lead, captain, other], t(30)).length, 1);
  assert.equal(notices([{ ...row, role: 'Supervisor' }, lead, captain, other], t(30)).length, 0);
});

test('practice role boundaries and alert transitions', async () => {
  const { rehearsalTeam, alertKey, phase, needsAttention } = await import('../app/lib/tracking/model');
  const s = setup();
  const me = s.tick(start)[0];
  const cap = { ...me, person: 'cap', role: 'Zone captain' as const },
    sup = { ...me, person: 'sup', role: 'Supervisor' as const };
  const rows = [me, cap, sup, { ...me, team: 'unrelated', person: 'another' }];
  assert.deepEqual(rehearsalTeam(rows, me), []);
  assert.deepEqual(rehearsalTeam(rows, cap), [me]);
  assert.deepEqual(rehearsalTeam(rows, sup), [me, cap]);
  assert(!needsAttention(me));
  const raised = { ...me, status: 'Escalated', pending: { ...me.pending!, raisedAt: start } };
  assert(needsAttention(raised));
  assert.equal(phase(raised.pending, start), 4);
  assert.notEqual(alertKey(raised), alertKey(me));
});

test('departure stages require fresh accurate evidence and recover on return', () => {
  const store = setup();
  store.put('zone', 'gate', {team:member.team,id:'gate',name:'Gate',points:[fix],radius:80});
  store.put('stream',member.id,true);
  store.put('consent',member.id,true);
  store.record(member,store.tick(start)[0].pending!,fix,start);
  function read(n:number, lat=9.01, accuracy=10) {
    store.record(member, store.create(member,'Foreground',t(n)), {...fix,lat,accuracy,captured:t(n)},t(n));
    return store.tick(t(n))[0];
  }
  assert.equal(read(1).monitor,'Checking boundary');
  assert.equal(store.tick(t(4))[0].monitor,'Checking boundary');
  assert.equal(read(4).monitor,'Outside');
  assert.equal(read(8).monitor,'Outside');
  const captain = {...member, status:'Inside',role:'Zone captain' as const,person:'c'};
  const supervisor = {...captain, role:'Supervisor' as const,person:'s'};
  const at11 = read(11);
  assert.equal(at11.monitor,'Captain review');
  assert.deepEqual(notices([at11,captain,supervisor],t(11)).map(x=>x.person),['c']);
  read(15); read(19);
  const at21 = read(21);
  assert.deepEqual(notices([at21,captain,supervisor],t(21)).map(x=>x.person),['s']);
  assert.equal(at21.stats?.departures,1);
  assert.equal(store.tick(t(26))[0].monitor,'Stale');
  assert.equal(read(27).monitor,'Checking boundary');
  assert.equal(read(28,9.01,200).monitor,undefined);
  assert.equal(read(30).monitor,'Checking boundary');
  assert.equal(read(31,9).status,'Inside');
  assert.equal(read(33,9).stats?.insideMs,2*minute);
  store.stopSharing(member.id);
  assert.equal(store.tick(t(34))[0].stream,undefined);
  store.db.close();
});

test('staffing separates unknown GPS and limits recommendations to available surplus', async ()=>{
  const {coverage,suggestions,nextReading} = await import('../app/lib/tracking/automation');
  const row = {...member,status:'Inside',last:{...makeCheck(member.id,'Initial',start,defaults),fix,result:'Inside' as const}};
  const groups = coverage([row,row,{...row,person:'two'},{...row,team:'dest',space:'Desk',person:'three',last:undefined},
    {...row,team:'dest2',space:'Hall B',person:'four',last:undefined}],{t1:1,dest:3,dest2:2},start,defaults);
  assert.equal(groups[0].inside,2);
  assert.equal(groups[1].unknown,1);
  assert.equal(groups[1].gap,2);
  assert.equal(suggestions(groups).length,1);
  assert.equal(coverage([row],{t1:1},t(6),defaults)[0].gap,0);
  assert.equal(nextReading(fix,{...fix,captured:t(1)},defaults),120);
  assert.equal(nextReading(fix,{...fix,lat:9.002,captured:t(1)},defaults),30);
});

test('overdue breaks request lead confirmation without restarting GPS', () => {
  const store = setup();
  store.put('stream',member.id,true);
  store.setDuty(member,'Break',start);
  const lead = {...member,role:'Zone captain' as const,person:'c',status:'Inside'};
  const onBreak = store.tick(t(60))[0];
  assert.equal(onBreak.monitor,'Break overdue');
  assert.equal(onBreak.last,undefined);
  assert.equal(onBreak.stream,undefined);
  assert.deepEqual(notices([onBreak,lead],t(60)).map(x=>x.person),['c']);
  store.setDuty(store.members()[0],'On duty',t(64));
  const returned = store.tick(t(65))[0];
  assert.equal(returned.stats?.breakMs,64*minute);
  assert.equal(returned.monitor,undefined);
  assert.equal(returned.stream,undefined);
  store.db.close();
});

test('mobile code and device session expire and a break permanently invalidates a paired phone',async()=>{
  const {issueCode, mobileKey, mobileAction} = await import('../app/lib/tracking/mobile');
  type Ticket = import('../app/lib/tracking/mobile').Ticket;
  const store = setup();
  const issued = issueCode(store,store.tick(start)[0],start);
  const key = mobileKey(issued.code);
  const ticket = store.get<Ticket>('pair',key)!;
  assert.equal(mobileAction(store,ticket,key,t(5),'pair'),undefined);
  const paired = mobileAction(store,ticket,key,t(1),'pair');
  assert(paired?.token);
  const deviceKey = mobileKey(paired.token);
  const session = store.get<Ticket>('pair',deviceKey)!;
  assert.equal(store.tick(t(1))[0].stream,undefined);
  assert.equal(mobileAction(store,session,deviceKey,t(2),'share',{...fix,captured:t(2)})?.interval,30);
  assert.equal(store.tick(t(2))[0].background,true);
  const lease = store.get<Ticket>('pair',deviceKey)!;
  assert.equal(mobileAction(store,lease,deviceKey,t(7),'share',{...fix,captured:t(7)}),undefined);
  store.setDuty(store.members()[0],'Break',t(3));
  store.setDuty(store.members()[0],'On duty',t(4));
  assert.equal(mobileAction(store,lease,deviceKey,t(4),'share',{...fix,captured:t(4)}),undefined);
  assert.equal(store.tick(t(4))[0].background,false);
  store.db.close();
});

test('staffing time series keeps earlier targets and distinguishes unknown coverage',async()=>{
  const {staffingSummary}=await import('../app/lib/tracking/history');
  const store=setup();
  store.put('config','target:t1',3);
  store.tick(start);
  store.put('config','target:t1',1);
  store.tick(t(5));
  store.tick(t(5));
  const records=store.all<import('../app/lib/tracking/model').StaffingSample>('staffing');
  assert.equal(records.length,2);
  assert.equal(records[0].required,3);
  const summary=staffingSummary(records);
  assert.equal(summary.short,1);
  assert.equal(summary.covered,0);
  assert.equal(summary.unknown,1);
  assert.equal(summary.peak?.gap,2);
  store.db.close();
});
test('response times use team, shift boundaries, first response and exclude confidential and cancelled cases',async()=>{
  const {timingRows,responseSummary}=await import('../app/lib/tracking/history');
  const {practiceDesk,cast}=await import('../app/lib/alerts/practice');
  const incident=practiceDesk()(cast[0]).items[0];
  const row={...incident,status:'Closed' as const,created:start,ack:t(4),resolved:t(8),timeline:[{action:'Respond',at:t(1),by:'test',text:''}]};
  const rows=timingRows([row,{...row,created:t(60)},{...row,area:{...row.area,id:'other'}},{...row,confidential:true},{...row,status:'Cancelled'}]);
  assert.equal(rows.length,3);
  const metrics=responseSummary(rows,row.area.id,start,t(60),t(90));
  assert.equal(metrics.count,1);
  assert.equal(metrics.mean,60);
  assert.equal(metrics.resolution,480);
});

test('withdrawal hides a fast phone clock reading even after immediate re-consent', () => {
  const store = setup();
  try {
    const point = { ...fix, member: member.id, segment: start, result: 'Inside' };
    store.put('trail', 'before', { ...point, captured: start + 4000, received: start });
    store.put('stream', 'hidden:' + member.id, start + 1000);
    store.put('consent', member.id, true);
    const after = { ...point, captured: start + 2000, received: start + 2000 };
    store.put('trail', 'after', after);
    assert.deepEqual(store.playback(member.id, start + 6000), [after]);
  } finally {
    store.db.close();
  }
});

test('leads on break or checked out still hear escalations in their team; captains only for their volunteers', () => {
  const s = setup();
  const row = s.tick(start)[0];
  const lead = { ...row, person: 'a:sup', id: 's', role: 'Supervisor' as const, pending: undefined, duty: 'Checked out' as const };
  const captain = { ...lead, person: 'a:cap', id: 'c', role: 'Zone captain' as const, duty: 'Break' as const };
  const late = t(31); // past the 30 minute escalation
  const escalated = notices([row, lead, captain], late).filter((x) => x.id.includes(':escalate:')).map((x) => x.person);
  assert.deepEqual(escalated.sort(), ['a:cap', 'a:sup']);
  // A captain not assigned to this volunteer is not told, on duty or not.
  const allowed = new Set(['a:sup:' + row.team + ':' + row.person]);
  assert.deepEqual(notices([row, lead, captain], late, allowed).filter((x) => x.id.includes(':escalate:')).map((x) => x.person), ['a:sup']);
});

test('a zone review with the captain off duty reaches the captain and the supervisors', () => {
  const store = setup();
  store.put('zone', 'gate', { team: member.team, id: 'gate', name: 'Gate', points: [fix], radius: 80 });
  store.put('stream', member.id, true);
  store.put('consent', member.id, true);
  store.record(member, store.tick(start)[0].pending!, fix, start);
  const read = (n: number) => {
    store.record(member, store.create(member, 'Foreground', t(n)), { ...fix, lat: 9.01, accuracy: 10, captured: t(n) }, t(n));
    return store.tick(t(n))[0];
  };
  for (const n of [1, 4, 8]) read(n);
  const at11 = read(11);
  assert.equal(at11.monitor, 'Captain review');
  const captain = { ...member, status: 'Inside', role: 'Zone captain' as const, person: 'c', duty: 'Break' as const };
  const supervisor = { ...captain, role: 'Supervisor' as const, person: 's', duty: 'Checked out' as const };
  assert.deepEqual(notices([at11, captain, supervisor], t(11)).map((x) => x.person).sort(), ['c', 's']);
});
