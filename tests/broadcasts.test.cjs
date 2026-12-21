// Broadcasts: the admin's own text reaches every recipient. No provider or database is contacted.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const next = require('next/server');

function load(file, mocks) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (k) => mocks[k] ?? require(k));
  return exports;
}

const realFetch = global.fetch;
function providerDouble(failBatch = -1) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, key: init.headers['Idempotency-Key'], body: JSON.parse(init.body) });
    return { ok: calls.length - 1 !== failBatch };
  };
  return calls;
}
test.afterEach(() => {
  global.fetch = realFetch;
});
process.env.RESEND_API_KEY = 're_test';
process.env.EMAIL_FROM = 'CPHIA <notices@example.org>';

const notice = load('app/lib/email/notice.ts', {});
const noWait = async () => {};

test('Every email carries the written subject and text, 100 per provider call', async () => {
  const calls = providerDouble();
  const emails = Array.from({ length: 250 }, (_, i) => ({
    to: 'v' + i + '@example.org',
    subject: 'Gate change',
    text: 'Use Gate 3 tomorrow.\nBring your badge.',
  }));
  const results = await notice.sendNoticeEmails(emails, 'broadcast-x', noWait);
  assert.deepEqual(calls.map((c) => c.body.length), [100, 100, 50]);
  assert.ok(calls.every((c) => c.url === 'https://api.resend.com/emails/batch'));
  assert.deepEqual(calls.map((c) => c.key), ['broadcast-x-0', 'broadcast-x-1', 'broadcast-x-2']);
  const first = calls[0].body[0];
  assert.equal(first.subject, 'Gate change');
  assert.equal(first.text, 'Use Gate 3 tomorrow.\nBring your badge.');
  assert.deepEqual(first.to, ['v0@example.org']);
  assert.ok(first.html.includes('Use Gate 3 tomorrow.<br>Bring your badge.'));
  assert.ok(!JSON.stringify(calls).includes('Volunteer ID'));
  assert.equal(results.filter((r) => r === 'sent').length, 250);
});

test('A failed provider call marks only its own batch as failed', async () => {
  providerDouble(1);
  const emails = Array.from({ length: 250 }, (_, i) => ({ to: i + '@x.org', subject: 's', text: 't' }));
  const results = await notice.sendNoticeEmails(emails, 'k', noWait);
  assert.equal(results.slice(0, 100).every((r) => r === 'sent'), true);
  assert.equal(results.slice(100, 200).every((r) => r === 'failed'), true);
  assert.equal(results.slice(200).every((r) => r === 'sent'), true);
});

test('Text is escaped in the HTML version', () => {
  assert.ok(notice.noticeHtml('<b>', '<script>x</script>').includes('&lt;script&gt;x&lt;/script&gt;'));
});

// In-memory database double that, like the real API, returns at most 1,000 rows per request.
function databaseDouble(approved) {
  const tables = {
    ops_cohorts: [{ id: 'c1', code: 'CPHIA' }],
    registrations: Array.from({ length: approved }, (_, i) => ({
      id: 'r' + String(i).padStart(5, '0'),
      email: 'p' + i + '@example.org',
      phone: '+2519' + i,
      cohort: 'CPHIA',
      review_status: 'approved',
    })),
    ops_broadcasts: [],
    ops_broadcast_recipients: [],
  };
  const db = {
    tables,
    from(table) {
      let rows = tables[table].slice();
      let pending;
      const q = {
        select: () => q,
        eq(k, v) {
          rows = rows.filter((r) => r[k] === v);
          return q;
        },
        in(k, vs) {
          rows = rows.filter((r) => vs.includes(r[k]));
          return q;
        },
        order: () => q,
        range(a, b) {
          rows = rows.slice(a, Math.min(b, a + 999) + 1);
          return q;
        },
        insert(values) {
          const list = (Array.isArray(values) ? values : [values]).map((v, i) => ({
            id: table + tables[table].length + '-' + i,
            ...v,
          }));
          tables[table].push(...list);
          rows = list;
          return q;
        },
        update(values) {
          pending = values;
          return q;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then(resolve) {
          if (pending) rows.forEach((r) => Object.assign(tables[table].find((t) => t.id === r.id), pending));
          return resolve({ data: rows.slice(0, 1000), error: null });
        },
      };
      return q;
    },
  };
  return db;
}

async function sendBroadcast(approved) {
  const db = databaseDouble(approved);
  const later = [];
  const base = {
    '@/app/lib/supabase/server': { getSupabaseAdmin: () => db },
    '@/app/lib/supabase/read-all': load('app/lib/supabase/read-all.ts', {}),
    '@/app/lib/email/notice': { ...notice, sendNoticeEmails: (e, k) => notice.sendNoticeEmails(e, k, noWait) },
  };
  const deliver = load('app/lib/broadcasts/deliver.ts', base);
  const route = load('app/api/admin/broadcasts/route.ts', {
    ...base,
    'next/server': { ...next, after: (fn) => later.push(fn) },
    '@/app/lib/broadcasts/deliver': deliver,
    '@/app/lib/admin/activity': { logActivity: async () => {} },
    '@/app/lib/admin/guard': {
      requireCapability: async () => ({ ok: true, session: { id: 'admin-1', fullName: 'Desk' } }),
      dbError: (e) => next.NextResponse.json({ e }, { status: 500 }),
    },
  });
  const request = new next.NextRequest('http://localhost/api/admin/broadcasts', {
    method: 'POST',
    body: JSON.stringify({ cohortId: 'c1', channel: 'email', subject: 'Gate change', body: 'Use Gate 3.' }),
  });
  const response = await route.POST(request);
  const payload = await response.json();
  for (const job of later) await job();
  return { db, payload, status: response.status };
}

test('An event of 2,500 volunteers: everyone is recorded and emailed, none left queued', async () => {
  const calls = providerDouble();
  const { db, payload, status } = await sendBroadcast(2500);
  assert.equal(status, 200);
  assert.equal(payload.recipients, 2500);
  assert.equal(db.tables.ops_broadcast_recipients.length, 2500);
  assert.equal(calls.reduce((n, c) => n + c.body.length, 0), 2500);
  assert.ok(calls.every((c) => c.body.every((e) => e.text === 'Use Gate 3.' && e.subject === 'Gate change')));
  assert.equal(db.tables.ops_broadcast_recipients.filter((r) => r.status === 'sent').length, 2500);
});

test('Without email configured, nothing is recorded and the admin is told', async () => {
  const key = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const { db, status } = await sendBroadcast(10);
    assert.equal(status, 503);
    assert.equal(db.tables.ops_broadcasts.length, 0);
  } finally {
    process.env.RESEND_API_KEY = key;
  }
});
