// All HTTP is intercepted in this process. Never load the project's .env.local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

test('isolated live-mode flow with synthetic Supabase, browser GPS and Telegram', async () => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'location-live-'));
  const original = global.fetch;
  const sql = process.env.TRACKING_TEST_SQL === '1' ? await require('./tracking-postgres.cjs').start() : null;
  const entries = new Map<string, [string, string, unknown]>();
  let revision = randomUUID();
  let seq = 0;
  const signals: string[][] = [];
  const written = new Map<string, number>();
  let offline = false;
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  let captainAssigned = true;
  let revoked = false,
    allowed = true,
    deliveries = 0;
  const person = '101',
    supervisor = '102',
    captain = '103',
    operator = '104';
  const team = {
    name: 'Gate',
    sector: 'Protocol',
    status: 'active',
    supervisor_admin_id: supervisor,
    co_supervisor_admin_id: null,
    ops_team_leads: [{ admin_id: captain }],
    ops_team_members: [{ registration_id: person }],
  };
  const shift = {
    id: 'shift',
    name: 'Test',
    team_id: 'team',
    shift_date: day,
    start_time: '00:00:00',
    end_time: '23:59:59',
    location: 'Hall',
    sector: 'Protocol',
    ops_teams: team,
    ops_attendance: [
      {
        registration_id: person,
        status: 'present',
        registrations: { first_name: 'Example', review_status: 'approved', registration_id: 'DEMO' },
      },
    ],
  };
  const env = {
    TRACKING_MODE: 'live',
    NEXT_PUBLIC_SUPABASE_URL: 'https://unit.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic',
    ADMIN_SESSION_SECRET: randomUUID(),
    TRACKING_APP_URL: 'https://test.invalid',
    TRACKING_BOT_TOKEN: 'sample',
    TRACKING_WEBHOOK_SECRET: randomUUID(),
    TRACKING_BOT_NAME: 'mock',
  };
  Object.assign(process.env, env);
  global.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === 'api.telegram.org') {
      deliveries++;
      assert(!String(init?.body).includes('latitude'));
      return Response.json({ ok: true });
    }
    assert.equal(url.hostname, 'unit.invalid');
    const table = url.pathname.split('/').pop(),
      fields = url.searchParams.get('select') || '';
    if (['tracking_snapshot', 'tracking_commit', 'tracking_read', 'tracking_write', 'tracking_save', 'tracking_changes', 'tracking_load'].includes(table!)) {
      if (offline) return Response.json({ message: 'offline' }, { status: 403 });
      const args = JSON.parse(String(init?.body));
      if (sql) return Response.json(await sql.rpc(table, args));
      // Row-level commits: compare each changed row and the zones/settings guard.
      const hash = (v: unknown) => JSON.stringify(v);
      const guard = () => hash([...entries.values()].filter(([k, key]) => k === 'zone' || (k === 'config' && key === 'settings'))
        .sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)));
      if (table === 'tracking_read' || table === 'tracking_load')
        return Response.json({ revision, seq, guard: guard(), entries: [...entries.values()].map(e => [...e, hash(e[2])]) });
      if (table === 'tracking_changes')
        return Response.json({ last: signals.length, rows: signals.map((t, i) => [i + 1, t]).slice(Math.max(0, (args.p_after ?? signals.length) - 500)) });
      if (table === 'tracking_save' || table === 'tracking_write') {
        if (args.p_guard !== guard()) return Response.json(false);
        // This fake shows every row to every view, so an absent row that now exists is a conflict.
        for (const [k, key, h] of args.p_expect) {
          const id = JSON.stringify([k, key]), row = entries.get(id);
          if (h === null ? !!row && (table === 'tracking_save' || (written.get(id) ?? 0) > args.p_seq) : (row ? hash(row[2]) : null) !== h)
            return Response.json(false);
        }
        if (args.p_teams?.length) signals.push(args.p_teams);
        seq++;
        for (const item of args.p_changes) {
          const id = JSON.stringify(item.slice(0, 2));
          written.set(id, seq);
          if (item.length === 2) entries.delete(id);
          else entries.set(id, item);
        }
        revision = randomUUID();
        return Response.json(true);
      }
      if (table === 'tracking_snapshot') return Response.json({ revision, entries: [...entries.values()] });
      if (revision !== args.p_revision) return Response.json(false);
      for (const item of args.p_changes) {
        const id = JSON.stringify(item.slice(0, 2));
        if (item.length === 2) entries.delete(id);
        else entries.set(id, item);
      }
      revision = randomUUID();
      return Response.json(true);
    }
    assert.equal(init?.method || 'GET', 'GET');
    if (table === 'ops_shifts') return Response.json([shift]);
    if (table === 'ops_team_members')
      return Response.json(shift.ops_teams.ops_team_members.map((m) => ({ team_id: shift.team_id, ...m })));
    if (table === 'ops_attendance')
      return Response.json(shift.ops_attendance.map((m) => ({ shift_id: shift.id, checked_in_at: null, ...m })));
    if (table === 'leadership_scope') return Response.json([captain,supervisor]
      .filter(id => id !== captain || captainAssigned)
      .filter(id => !url.searchParams.has('admin_id') || url.searchParams.get('admin_id') === 'eq.' + id)
      .map(admin_id => ({ admin_id, team_id: 'team', registration_id: person, captain_id: captainAssigned ? captain : null })));
    if (table === 'admin_device_sessions') return Response.json(revoked ? null : { id: 'device' });
    if (table === 'ops_teams')
      return Response.json(
        url.searchParams.get('supervisor_admin_id') === 'eq.' + supervisor || url.searchParams.has('id')
          ? [{ id: 'team' }]
          : [],
      );
    if (table === 'ops_team_leads')
      return Response.json(url.searchParams.get('admin_id') === 'eq.' + captain ? [{ team_id: 'team' }] : []);
    if (table === 'admins') {
      if (fields === 'id,full_name')
        return Response.json([
          { id: supervisor, full_name: 'Lead' },
          { id: captain, full_name: 'Captain' },
        ]);
      return Response.json({
        role: 'admin',
        role_key:
          url.searchParams.get('id') === 'eq.' + captain
            ? 'zone_captain'
            : url.searchParams.get('id') === 'eq.' + supervisor
              ? 'supervisor'
              : 'desk',
        status: 'active',
        session_version: 0,
        permissions: allowed ? ['floor', 'floor.locations', 'floor.request','floor.zones'] : ['floor'],
      });
    }
    throw Error('Unexpected request');
  };
  try {
    const { NextRequest } = await import('next/server');
    const { signAdminJwt, ADMIN_SESSION_COOKIE } = await import('../app/lib/admin/session');
    const { signPortalJwt, PORTAL_SESSION_COOKIE } = await import('../app/lib/portal/session');
    const { GET, POST } = await import('../app/api/tracking/route');
    const { POST: telegram } = await import('../app/api/tracking/telegram/route');
    const { runChecks } = await import('../app/lib/tracking/notify');
    process.chdir(dir);
    const account = async (id: string) =>
      ADMIN_SESSION_COOKIE +
      '=' +
      (await signAdminJwt({
        id,
        email: 'test@example.invalid',
        role: 'admin',
        roleKey: id === captain ? 'zone_captain' : id === supervisor ? 'supervisor' : 'desk',
        fullName: 'Desk',
        sessionVersion: 0,
        sessionId: 'device',
        permissions: ['floor'],
      }));
    const desk = await account(operator);
    const volunteer =
      PORTAL_SESSION_COOKIE +
      '=' +
      (await signPortalJwt({
        registrationUuid: person,
        registrationId: 'DEMO',
        email: 'v@example.invalid',
        fullName: 'Test',
      }));
    const api = (view: string, cookie: string, data?: unknown) => {
      const request = new NextRequest('http://localhost/api/tracking?view=' + view, {
        headers: { cookie, 'content-type': 'application/json' },
        method: data ? 'POST' : 'GET',
        body: data ? JSON.stringify(data) : undefined,
      });
      return data ? POST(request) : GET(request);
    };
    offline = true;
    assert.equal((await api('desk', desk)).status, 503);
    offline = false;
    const d = await (await api('desk', desk)).json();
    assert.equal(d.rows.length, 3);
    assert.equal(d.sample, false);
    assert.equal(
      (await api('desk', desk, { action: 'registerDemo', names: ['Test', 'Test', 'Test'] })).status,
      403,
    );
    allowed = false;
    assert.equal((await api('desk', desk)).status, 403);
    allowed = true;
    revoked = true;
    assert.equal((await api('desk', desk)).status, 403);
    revoked = false;
    const mine = await (await api('portal', volunteer)).json();
    assert.equal(mine.rows.length, 1);
    const me = mine.rows[0];
    assert.equal((await api('portal', volunteer, { action: 'request', ids: [me.id] })).status, 403);
    const cap = await account(captain),
      sup = await account(supervisor);
    const captainBoard = await (await api('desk', cap)).json();
    assert.deepEqual(captainBoard.rows.map((r: { role: string }) => r.role).sort(), [
      'Volunteer',
      'Zone captain',
    ]);
    assert.equal(captainBoard.manage, false);
    // Keep the same signed session, shift and team. Only the individual grant changes.
    captainAssigned = false;
    const transferred = await (await api('desk', cap)).json();
    assert.deepEqual(transferred.rows.map((r: { person: string }) => r.person), ['a:' + captain]);
    assert.equal((await api('desk', cap, { action: 'request', ids: [me.id] })).status, 403);
    assert.equal((await api('desk', cap, { action: 'verifyPhysical', id: me.id, check: me.pending.id })).status, 403);
    assert.equal((await (await api('desk', sup)).json()).rows.length, 2);
    captainAssigned = true;
    assert.equal((await api('desk', cap, { action: 'request', ids: ['shift:a:' + supervisor] })).status, 403);
    assert.equal((await (await api('desk', sup)).json()).rows.length, 3);
    assert.equal(
      (await api('desk', cap, { action: 'verifyPhysical', id: 'shift:a:' + supervisor })).status,
      403,
    );
    assert.equal(
      (await api('desk', cap, { action: 'verifyPhysical', id: 'shift:a:' + captain })).status,
      403,
    );
    const decline = { action: 'decline', id: me.id, inPerson: true, check: me.pending.id };
    assert.equal((await api('portal', volunteer, { ...decline, check: 'old' })).status, 409);
    assert.equal((await api('portal', volunteer, decline)).status, 200);
    for (const cookie of [cap, sup]) {
      const personal = await (await api('lead', cookie)).json();
      assert.equal(personal.rows.length, 1);
      assert.equal(personal.assistance, 1);
      assert.equal(personal.rows[0].role, cookie === cap ? 'Zone captain' : 'Supervisor');
    }
    const link = await (await api('portal', volunteer, { action: 'pair' })).json();
    const code = new URL(link.url).searchParams.get('start');
    await telegram(
      new NextRequest('http://localhost/api/tracking/telegram', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': env.TRACKING_WEBHOOK_SECRET },
        body: JSON.stringify({ message: { chat: { id: 99, type: 'private' }, text: '/start ' + code } }),
      }),
    );
    await runChecks();
    await runChecks();
    assert.equal(deliveries, 1);
    const share = {
      action: 'share',
      id: me.id,
      check: me.pending.id,
      fix: { lat: 9, lng: 38, accuracy: 12, captured: Date.now() },
    };
    assert.equal((await api('portal', volunteer, share)).status, 403);
    assert.equal((await api('portal', volunteer, { ...share, consent: true, shiftSharing: true })).status, 200);
    assert.equal((await (await api('portal', volunteer)).json()).rows[0].stream, true);
    assert.equal((await (await api('portal', volunteer)).json()).rows[0].last.fix.lat, 9);
    assert.equal(existsSync(join(dir, '.tracking')), false);
    const stop = {action:'stream',id:me.id,on:false};
    assert.equal((await api('portal',volunteer,stop)).status,200);
    assert.equal((await api('portal',volunteer,{...share,foreground:true,consent:true})).status,403);
    const restart = {...share,foreground:true,consent:true,shiftSharing:true,fix:{...share.fix,captured:Date.now()}};
    assert.equal((await api('portal',volunteer,restart)).status,200);
    const { withTracking } = await import('../app/lib/tracking/persistence');
    const increment = () =>
      withTracking({ view: 'board' }, async (store) => {
        const count = store.get<number>('config', 'test-count') || 0;
        await new Promise((resolve) => setTimeout(resolve, 5));
        store.put('config', 'test-count', count + 1);
      });
    await Promise.all([increment(), increment()]);
    assert.equal(await withTracking({ view: 'board' }, (s) => s.get('config', 'test-count')), 2);
    assert.equal((await (await api('lead', cap)).json()).assistance, 0);
    assert.equal((await api('desk', cap, { action: 'request', ids: [me.id] })).status, 200);
    const next = await (await api('portal', volunteer)).json();
    assert.equal(next.rows[0].pending.kind, 'Manual');
    assert.equal((await api('portal', volunteer, decline)).status, 409);
    assert.equal((await api('portal', volunteer, { ...share, consent: true })).status, 409);
    assert.equal((await api('portal', volunteer, { action: 'withdraw', id: me.id })).status, 200);
    assert(!(await (await api('portal', volunteer)).json()).rows[0].last);
    assert.equal((await api('portal', volunteer, { ...share, foreground: true, consent: true })).status, 403);

    const {POST: mobile} = await import('../app/api/tracking/mobile/route');
    const call = (secret:string, body:object) => mobile(new Request('https://unit.invalid/api/tracking/mobile', {
      method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},
      body:JSON.stringify(body)
    }));
    const replay = (cookie:string)=>GET(new NextRequest('http://localhost/api/tracking?view=desk&replay='+encodeURIComponent(me.id),{headers:{cookie}}));
    assert.equal((await replay(cap)).status,403);
    assert.deepEqual((await (await replay(desk)).json()).points,[]);
    const pair = {action:'mobileCode',id:me.id,replay:true};
    assert.equal((await api('portal',volunteer,pair)).status,403);
    process.env.TRACKING_MOBILE = 'enabled';
    assert.equal((await api('lead',cap,pair)).status,403);
    const {code:pairCode} = await (await api('portal',volunteer,pair)).json();
    assert.match(pairCode,/^[A-F0-9]{20}$/);
    const responses = await Promise.all([call(pairCode,{action:'pair'}),call(pairCode,{action:'pair'})]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,403]);
    const {token} = await responses.find(r=>r.ok)!.json();
    assert.equal((await call(token,{action:'pair'})).status,403);
    const gps = {action:'share',fix:{...share.fix,captured:Date.now()}};
    assert.equal((await call(token,gps)).status,400);
    assert.equal((await call(token,{...gps,consent:true})).status,200);
    const live = (await (await api('portal',volunteer)).json()).rows[0];
    assert(live.background);
    assert.equal((await (await replay(desk)).json()).points.length,1);
    const history = await (await GET(new NextRequest('http://localhost/api/tracking?view=desk&history=1',{headers:{cookie:desk}}))).json();
    assert(history.staffing.length>0);
    assert(history.history.every((c:{fix?:unknown})=>!c.fix));

    assert.equal(live.pending.kind,'Manual');
    assert.equal((await api('portal',volunteer,stop)).status,200);
    assert.equal((await call(token,{...gps,consent:true})).status,403);
    const {code:another} = await (await api('portal',volunteer,pair)).json();
    const nextDevice = await (await call(another,{action:'pair'})).json();
    assert.equal((await call(nextDevice.token,{action:'stop'})).status,200);
    assert.equal((await call(nextDevice.token,{...gps,consent:true})).status,403);
    assert.equal((await api('portal',volunteer,{action:'withdraw',id:me.id})).status,200);
    assert.deepEqual((await (await replay(desk)).json()).points,[]);
    delete process.env.TRACKING_MOBILE;
  } finally {
    process.chdir(cwd);
    global.fetch = original;
    await sql?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
