// Run the actual route logic against an isolated, in-memory PostgREST double.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const { NextRequest, NextResponse } = require('next/server');
const id = () => crypto.randomUUID();
const event = id(),
  team = id(),
  otherTeam = id(),
  volunteer = id(),
  outsider = id(),
  lead = id(),
  captain = id(),
  manager = id();
const courseId = id(),
  lesson = id();
const content = {
  title: 'Test course',
  description: '',
  instructor: '',
  language: 'English',
  minutes: 30,
  deadline: '',
  mandatory: true,
  lessons: [
    {
      id: lesson,
      kind: 'Rules',
      text: 'Arrive early',
      title: 'Arrival',
      module: 'Orientation',
      url: '',
      download: false,
    },
  ],
  quiz: [{ question: 'Arrive early?', options: ['Yes', 'No'], answer: 0 }],
  pass: 80,
  session: { venue: 'Practice', start: '2020-01-01T12:00', end: '2020-01-01T13:00', requireOnline: true },
};
const session = (key, adminId, permissions) => ({
  id: adminId,
  fullName: key,
  role: 'admin',
  roleKey: key,
  permissions,
});
const boss = session('admin', manager, ['courses.manage']);
const supervisor = session('supervisor', lead, ['courses.monitor', 'courses.attendance', 'courses.author']);
const zone = session('zone_captain', captain, ['courses.monitor']);
const student = { registrationUuid: volunteer, fullName: 'Demo' };
function person(key, role, space) {
  return { learner: key, role, teams: [space], cohort_id: event, name: role, code: '', sector: '' };
}
const people = [
  person('v:' + volunteer, 'Volunteer', team),
  person('v:' + outsider, 'Volunteer', otherTeam),
  person('a:' + captain, 'Zone captain', team),
  person('a:' + lead, 'Supervisor', team),
];
let tables;
function reset() {
  tables = {
    training_courses: [
      { id: courseId, content, status: 'draft', author: lead, cohort_id: event, revision: 1 },
    ],
    leadership_scope: [lead,captain].map(admin_id => ({ team_id: team, registration_id: volunteer, admin_id, captain_id: captain })),
    training_directory: people,
    training_enrollments: [],
    ops_teams: [
      { id: team, cohort_id: event, supervisor_admin_id: lead, status: 'active' },
      { id: otherTeam, cohort_id: event, status: 'active' },
    ],
    ops_cohorts: [{ id: event, code: 'TEST', block_untrained: false }],
    ops_team_leads: [{ team_id: team, admin_id: captain }],
  };
}
const db = {
  from(table) {
    const rows = tables[table];
    assert.ok(rows, 'Unexpected table ' + table);
    let matches = rows.slice(),
      patch;
    const result = (data) => ({ data: structuredClone(data), error: null });
    const q = {
      select() {
        return q;
      },
      or(filter) {
        const recent = /^reminded_at\.is\.null,reminded_at\.lt\.(.+)$/.exec(filter ?? '');
        if (recent) matches = matches.filter((r) => !r.reminded_at || r.reminded_at < recent[1]);
        return q;
      },
      match(filter) {
        matches = matches.filter(row => Object.entries(filter).every(([k,v]) => row[k] === v));
        return q;
      },
      order() {
        return q;
      },
      eq(k, v) {
        matches = matches.filter((r) =>
          k === 'progress->>ranked' ? String(r.progress.ranked) === v : r[k] === v,
        );
        return q;
      },
      is(k, v) {
        return q.eq(k, v);
      },
      in(k, vs) {
        matches = matches.filter((r) => vs.includes(r[k]));
        return q;
      },
      not(k, op, v) {
        assert.equal(op + v, 'isnull');
        matches = matches.filter((r) => r[k] !== null && r[k] !== undefined);
        return q;
      },
      overlaps(k, vs) {
        matches = matches.filter((r) => r[k].some((v) => vs.includes(v)));
        return q;
      },
      range(start, end) {
        matches = matches.slice(start, end + 1);
        return q;
      },
      update(values) {
        patch = values;
        return q;
      },
      insert(values) {
        const record = { ...values, id: id(), revision: 1, status: 'draft' };
        rows.push(record);
        matches = [record];
        return q;
      },
      upsert(values) {
        for (const value of values) {
          const learner = value.admin_id ? 'a:' + value.admin_id : 'v:' + value.registration_id;
          if (!rows.some((r) => r.learner === learner && r.course_id === value.course_id))
            rows.push({
              ...value,
              learner,
              id: id(),
              revision: 1,
              completed_at: null,
              certificate: null,
              progress: { done: {}, positions: {}, attempts: [] },
            });
        }
        return result(null);
      },
      single() {
        return q.maybeSingle();
      },
      maybeSingle() {
        assert.ok(matches.length <= 1);
        if (patch && matches.length) Object.assign(matches[0], patch);
        return result(matches[0] ?? null);
      },
      then(resolve) {
        if (patch) matches.forEach((r) => Object.assign(r, patch));
        return resolve(result(matches));
      },
    };
    return q;
  },
  rpc(name) {
    assert.equal(name, 'training_readiness');
    return { data: { pending: 1, blocked: tables.ops_cohorts[0].block_untrained } };
  },
};
const mocks = {
  '@/app/lib/supabase/server': { getSupabaseAdmin: () => db },
  '@/app/lib/admin/guard': {
    requireFeature: async (req) =>
      req.actor
        ? { ok: true, session: req.actor }
        : { ok: false, error: NextResponse.json({}, { status: 401 }) },
    isMissingTable: () => false,
  },
  '@/app/lib/portal/session': {
    verifyPortalSession: async (req) => req.actor,
    portalUnauthorized: () => NextResponse.json({}, { status: 401 }),
  },
};
function load(file) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (k) => mocks[k] ?? require(k));
  return exports;
}
mocks['@/app/lib/admin/permissions'] = load('app/lib/admin/permissions.ts');
mocks['../admin/leadership'] = load('app/lib/admin/leadership.ts');
mocks['@/app/lib/admin/team-scope'] = load('app/lib/admin/team-scope.ts');
mocks['./model'] = load('app/lib/courses/model.ts');
const { coursesRequest } = load('app/lib/courses/server.ts');
const { trainingGate } = load('app/lib/courses/deployment.ts');
async function call(actor, body, status = 200, desk = !actor?.registrationUuid) {
  const req = new NextRequest(
    'http://localhost/courses',
    body ? { method: 'POST', body: JSON.stringify(body) } : {},
  );
  req.actor = actor;
  const response = await coursesRequest(req, desk);
  const payload = await response.json();
  assert.equal(response.status, status, JSON.stringify(payload).slice(0, 180));
  return payload;
}
async function enroll() {
  await call(boss, { action: 'publish', id: courseId, revision: 1 });
  const assignment = { action: 'assign', id: courseId, revision: 2, learners: people.map((p) => p.learner) };
  await call(boss, assignment);
  await call(boss, assignment);
  assert.equal(tables.training_enrollments.length, 4);
  return tables.training_enrollments;
}
test.beforeEach(reset);
test('Both portals reject unauthenticated sessions', async () => {
  await call(null, null, 401, true);
  await call(null, null, 401, false);
});
test('Supervisors with permission draft but only management publishes', async () => {
  await call(supervisor, { action: 'save', content, event });
  await call({ ...supervisor, permissions: ['courses.monitor'] }, { action: 'save', content, event }, 403);
  await call(zone, { action: 'save', content, event }, 403);
  await call(supervisor, { action: 'publish', id: courseId, revision: 1 }, 403);
  await call(boss, { action: 'publish', id: courseId, revision: 1 });
  await call(boss, { action: 'save', id: courseId, revision: 2, content, event }, 409);
  await call(boss, { action: 'assign', id: courseId, revision: 2, learners: ['v:' + id()] }, 409);
});
test('Volunteer sees only own results, with no answer key or roster', async () => {
  const [, other] = await enroll();
  const view = await call(student);
  assert.equal(view.rows.length, 1);
  assert.equal(view.people.length, 0);
  assert.equal(view.courses[0].content.quiz[0].answer, -1);
  await call(student, { action: 'accept', id: other.id, lesson }, 403);
  await call(student, { action: 'policy', event, block: true }, 403);
});
test('Team leads see assigned learners only, with separate personal courses', async () => {
  const [own, other, capt] = await enroll();
  tables.training_directory = [...people, person('v:' + id(), 'Volunteer', team)];
  const zoneView = await call(zone),
    supView = await call(supervisor);
  assert.equal(zoneView.people.length, 1);
  assert.equal(supView.people.length, 2);
  assert.equal(zoneView.rows.length, 2);
  assert.equal(supView.rows.length, 3);
  await call(zone, { action: 'remind', id: own.id });
  assert.ok(own.reminded_at);
  await call(supervisor, { action: 'remind', id: other.id }, 403);
  await call(zone, { action: 'attend', id: own.id }, 403);
  await call(zone, { action: 'attend', id: capt.id }, 403);
});
test('Training issues exactly one certificate after the last required step', async () => {
  const [row] = await enroll();
  await call(student, { action: 'attend', id: row.id }, 403);
  await call(supervisor, { action: 'attend', id: row.id }, 400);
  await call(student, { action: 'accept', id: row.id, lesson });
  await call(student, { action: 'quiz', id: row.id, answers: [1] });
  await call(supervisor, { action: 'attend', id: row.id }, 400);
  await call(student, { action: 'quiz', id: row.id, answers: [0] });
  assert.equal(row.certificate, null);
  await call(supervisor, { action: 'attend', id: row.id });
  const issued = row.certificate;
  assert.ok(issued);
  await call(supervisor, { action: 'attend', id: row.id });
  assert.equal(row.certificate, issued);
  assert.equal((await call(student)).rows[0].certificate, issued);
});
test('Warnings can be acknowledged, strict event blocks cannot', async () => {
  const warning = await trainingGate(team, [volunteer], false);
  assert.equal((await warning.json()).error, 'TRAINING_WARNING');
  assert.equal(await trainingGate(team, [volunteer], true), null);
  await call(boss, { action: 'policy', event, block: true });
  const block = await trainingGate(team, [volunteer], true);
  assert.equal((await block.json()).error, 'TRAINING_REQUIRED');
});
test('Online-only courses issue a certificate immediately and archives keep the award', async () => {
  tables.training_courses[0].content = { ...content, session: null, quiz: [] };
  const [own] = await enroll();
  await call(student, { action: 'accept', id: own.id, lesson });
  assert.ok(own.certificate);
  await call(boss, { action: 'archive', id: courseId, revision: 2 });
  assert.equal((await call(student)).rows[0].certificate, own.certificate);
  await call(student, { action: 'accept', id: own.id, lesson }, 403);
});
test('Unassigned volunteers do not receive the course library', async () => {
  await enroll();
  const empty = await call({ registrationUuid: id(), fullName: 'Unassigned' });
  assert.equal(empty.courses.length, 0);
  assert.equal(empty.rows.length, 0);
});
test('Written work needs an admin grade and revocation preserves completion', async () => {
  tables.training_courses[0].content = {
    ...content,
    session: null,
    quiz: [
      { type: 'written', question: 'Why?', options: ['', ''], answer: 0, explanation: 'Review the policy' },
    ],
  };
  const [row] = await enroll();
  const id = row.id;
  await call(student, { action: 'accept', id, lesson });
  await call(student, { action: 'begin', id });
  const question = (await call(student)).courses[0].content.quiz[0];
  assert.equal(question.question, 'Why?');
  assert.equal(question.explanation, undefined);
  await call(student, { action: 'quiz', id, answers: ['For consistency'] });
  assert.equal(row.certificate, null);
  for (const actor of [student, supervisor, zone])
    await call(actor, { action: 'grade', id, answers: [1] }, 403);
  await call(boss, { action: 'grade', id, answers: [1] });
  const original = row.certificate;
  assert.ok(original);
  assert.equal((await call(student)).courses[0].content.quiz[0].explanation, 'Review the policy');
  await call(student, { action: 'revoke', id, reason: 'Mistake' }, 403);
  await call(boss, { action: 'revoke', id, reason: 'Mistake' });
  assert.ok(row.progress.revoked);
  await call(boss, { action: 'reissue', id });
  assert.ok(row.completed_at);
  assert.notEqual(row.certificate, original);
  assert.equal(row.progress.revoked, undefined);
});
test('Published learning paths assign, redact and unlock prerequisites', async () => {
  const prerequisite = id();
  tables.training_courses.push({
    id: prerequisite,
    status: 'published',
    revision: 2,
    cohort_id: event,
    content: { ...content, session: null, quiz: [] },
  });
  tables.training_courses[0].content = { ...content, prerequisites: [prerequisite] };
  await call(boss, { action: 'publish', id: courseId, revision: 1 });
  await call(boss, { action: 'assign', id: courseId, revision: 2, learners: ['v:' + volunteer] });
  const [dep, first] = tables.training_enrollments;
  assert.equal(first.course_id, prerequisite);
  assert.equal((await call(student)).courses[0].content.lessons[0].text, '');
  await call(student, { action: 'accept', lesson, id: dep.id }, 403);
  await call(student, { action: 'accept', lesson, id: first.id });
  assert.equal((await call(student)).courses[0].content.lessons[0].text, 'Arrive early');
  await call(student, { action: 'accept', lesson, id: dep.id });
  await call(boss, { action: 'archive', id: prerequisite, revision: 2 }, 409);
});
test('Shift warning requires a reason and strict events remain blocked', async () => {
  const { shiftTrainingGate } = load('app/lib/courses/deployment.ts');
  tables.ops_team_members = [{ team_id: team, registration_id: volunteer }];
  assert.equal((await shiftTrainingGate(team, { trainingReason: ' ' })).status, 409);
  assert.equal(await shiftTrainingGate(team, { trainingReason: 'Observer' }), null);
  tables.ops_cohorts[0].block_untrained = true;
  assert.equal((await shiftTrainingGate(team, { trainingReason: 'Observer' })).status, 409);
  assert.equal(await shiftTrainingGate(null, {}), null);
});

test('Version drafts preserve history and cannot spoof lineage or carry certificates forward', async () => {
  tables.training_courses[0].content = { ...content, session: null, quiz: [] };
  const [r] = await enroll();
  await call(student, { action: 'accept', id: r.id, lesson });
  const old = structuredClone(r);
  assert.ok(old.certificate);
  const request = { action: 'version', id: courseId, revision: 2 };
  await call(supervisor, request, 403);
  await call(student, request, 403);
  const draft = await call(boss, request);
  await call(boss, request, 409);
  await call(boss, { action: 'publish', id: draft.id, revision: 1 }, 400);
  const changes = {
    ...tables.training_courses[1].content,
    title: 'Updated briefing',
    releaseNotes: 'Updated arrival instructions',
    edition: { root: id(), source: id(), from: 1, number: 99 },
  };
  await call(boss, { action: 'save', event, id: draft.id, revision: 1, content: changes });
  assert.deepEqual(tables.training_courses[1].content.edition, {
    root: courseId,
    source: courseId,
    from: 1,
    number: 2,
  });
  await call(boss, { action: 'publish', id: draft.id, revision: 2 });
  assert.equal((await call(student)).courses.length, 1);
  await call(boss, { action: 'assign', id: draft.id, revision: 3, learners: [r.learner] });
  const view = await call(student);
  assert.equal(view.courses.length, 2);
  assert.equal(view.rows[1].certificate, null);
  assert.deepEqual(view.rows[1].progress.done, {});
  assert.deepEqual(r, old);
  await call(boss, request);
  assert.equal(tables.training_courses[2].content.edition.number, 3);
  assert.equal(tables.training_courses[2].content.title, content.title);
});
test('Leaderboard is opt-in, hides identity and prevents opting others in', async () => {
  tables.training_courses[0].content = { ...content, leaderboard: true };
  const [r, other] = await enroll();
  const opt = { action: 'rank', id: r.id, ranked: true };
  await call(student, { ...opt, id: other.id }, 403);
  assert.deepEqual((await call(student)).boards, {});
  await call(student, opt);
  assert.deepEqual((await call(student)).boards[courseId], [{ rank: 1, self: true, points: 0 }]);
  await call({ registrationUuid: outsider }, { ...opt, id: other.id });
  await call(student, { action: 'accept', id: r.id, lesson });
  assert.deepEqual((await call(student)).boards[courseId], [
    { rank: 1, self: true, points: 10 },
    { rank: 2, self: false, points: 0 },
  ]);
  await call(student, { ...opt, ranked: false });
  assert.deepEqual((await call(student)).boards, {});
});
test('A lead sees their true course-wide rank, not a rank among their own team', async () => {
  tables.training_courses[0].content = { ...content, leaderboard: true };
  const rows = await enroll();
  const mine = rows.find((r) => r.learner === 'a:' + captain);
  const outside = rows.find((r) => r.learner === 'v:' + outsider);
  await call(zone, { action: 'rank', id: mine.id, ranked: true });
  await call({ registrationUuid: outsider }, { action: 'rank', id: outside.id, ranked: true });
  await call({ registrationUuid: outsider }, { action: 'accept', id: outside.id, lesson });
  // The outsider is in another team, so the captain cannot see their record, but they outrank them.
  const view = await call(zone);
  assert.ok(!view.rows.some((r) => r.learner === 'v:' + outsider));
  assert.deepEqual(view.boards[courseId], [
    { rank: 1, self: false, points: 10 },
    { rank: 2, self: true, points: 0 },
  ]);
});
test('A lead reads only the directory of their own teams', async () => {
  await enroll();
  const seen = [];
  const from = db.from;
  db.from = (table) => {
    const q = from(table);
    if (table !== 'training_directory') return q;
    const overlaps = q.overlaps;
    q.overlaps = (k, vs) => (seen.push(vs), overlaps(k, vs));
    return q;
  };
  try {
    await call(zone);
  } finally {
    db.from = from;
  }
  assert.deepEqual(seen, [[team]]);
});
test('A supervisor assigns published courses to their own people only; a captain cannot', async () => {
  await call(boss, { action: 'publish', id: courseId, revision: 1 });
  const view = await call(supervisor);
  assert.equal(view.assign, true);
  assert.ok(view.courses.some((c) => c.id === courseId), 'published course offered before anyone is assigned');
  assert.equal((await call(zone)).assign, false);
  const assign = (who, learners, status) =>
    call(who, { action: 'assign', id: courseId, revision: 2, learners }, status);
  await assign(zone, ['v:' + volunteer], 403);
  await assign(supervisor, ['v:' + outsider], 409);
  await assign(supervisor, ['v:' + volunteer, 'a:' + captain]);
  assert.deepEqual(tables.training_enrollments.map((r) => r.learner).sort(), ['a:' + captain, 'v:' + volunteer].sort());
});
async function followUp(actor) {
  const req = new NextRequest('http://localhost/courses?followup=1');
  req.actor = actor;
  const res = await coursesRequest(req, true);
  return [res.status, await res.json()];
}
test('Overdue training is grouped by team and captain, and nudges reach only a lead\'s own people', async () => {
  tables.training_courses[0].content = { ...content, deadline: '2020-01-01' };
  const rows = await enroll();
  tables.leadership_scope.forEach((r) => (r.captain_name = 'Abel'));
  const [, boss_] = await followUp(boss);
  const [course] = boss_.followUp;
  assert.equal(course.total, 4);
  const hall = course.groups.find((g) => g.team === team && g.captain === 'Abel');
  assert.deepEqual(hall.people.map((p) => p.learner), ['v:' + volunteer]);
  assert.ok(course.groups.some((g) => g.captain === 'Leads'));
  const [, zone_] = await followUp(zone);
  assert.deepEqual(zone_.followUp[0].groups.flatMap((g) => g.people.map((p) => p.learner)), ['v:' + volunteer]);
  const [denied] = await followUp(student.registrationUuid ? { ...zone, permissions: [] } : zone);
  assert.equal(denied, 403);
  // Nudge: a captain cannot reach outside their volunteers, and each person once per 12 hours.
  await call(zone, { action: 'nudge', id: courseId, learners: ['v:' + outsider] }, 409);
  const first = await call(zone, { action: 'nudge', id: courseId, learners: ['v:' + volunteer] });
  assert.equal(first.nudged, 1);
  assert.ok(rows.find((r) => r.learner === 'v:' + volunteer).reminded_at);
  const again = await call(supervisor, { action: 'nudge', id: courseId, learners: ['v:' + volunteer] });
  assert.deepEqual([again.nudged, again.skipped], [0, 1]);
  await call(student, { action: 'nudge', id: courseId, learners: ['v:' + volunteer] }, 403);
});
test('Private media upload intent, streaming and download checks use local storage double', async () => {
  let key;
  db.storage = {
    from(bucket) {
      assert.equal(bucket, 'course-media');
      return {
        createSignedUploadUrl(file) {
          key = file;
          return { data: { signedUrl: 'https://storage.invalid/upload' } };
        },
        createSignedUrl(file, ttl, { download }) {
          assert.equal(file, key);
          assert.equal(ttl, 3600);
          return { data: { signedUrl: 'https://storage.invalid/' + (download ? 'download' : 'stream') } };
        },
      };
    },
  };
  const upload = { action: 'upload', mime: 'video/mp4' };
  await call(student, upload, 403);
  await call(boss, { ...upload, mime: 'text/html' }, 400);
  const { file } = await call(boss, upload);
  assert.ok(file.startsWith(manager + '/') && file.endsWith('.mp4'));
  tables.training_courses[0].content = {
    ...content,
    lessons: [{ ...content.lessons[0], kind: 'Video', file }],
  };
  async function media(actor, download = false) {
    const req = new NextRequest(
      'http://localhost/courses?course=' + courseId + '&lesson=' + lesson + (download ? '&download=1' : ''),
    );
    req.actor = actor;
    return coursesRequest(req, false);
  }
  assert.equal((await media(student)).status, 403);
  await enroll();
  const stream = await media(student);
  assert.equal(stream.status, 307);
  assert.equal(stream.headers.get('location'), 'https://storage.invalid/stream');
  assert.equal((await media(student, true)).status, 403);
  tables.training_courses[0].content.lessons[0].download = true;
  assert.equal((await media(student, true)).headers.get('location'), 'https://storage.invalid/download');
});
test('Reminder worker respects opt-in and deduplicates email and push without any network calls', async () => {
  const messages = [],
    claims = new Set();
  const local = {
    from(table) {
      if (table === 'training_dispatch')
        return {
          insert({ id }) {
            if (claims.has(id)) return { error: { code: '23505' } };
            claims.add(id);
            return {};
          },
        };
      return db.from(table);
    },
  };
  const [row] = await enroll();
  tables.training_enrollments = [
    {
      ...row,
      assigned_at: new Date().toISOString(),
      training_courses: { ...tables.training_courses[0], content: { ...content, session: null } },
    },
  ];
  tables.registrations = [{ id: volunteer, review_status: 'approved', email: 'learner@example.invalid' }];
  tables.training_delivery = [{ learner: row.learner, email: false, push: false }];
  tables.tracking_entries = [];
  const deps = {
    './model': mocks['./model'],
    '@/app/lib/supabase/server': { getSupabaseAdmin: () => local },
    '@/app/lib/tracking/persistence': {
      withTracking: async (_, work) => work({ get: () => ({ endpoint: 'https://example.invalid' }) }),
    },
    'web-push': { default: { sendNotification: async (_, body) => messages.push(JSON.parse(body).path) } },
  };
  const env = {
    COURSE_NOTIFICATIONS: 'live',
    TRACKING_MODE: 'live',
    RESEND_API_KEY: 'test',
    EMAIL_FROM: 'test@example.invalid',
    TRACKING_VAPID_PUBLIC: 'test',
    TRACKING_VAPID_PRIVATE: 'test',
    TRACKING_VAPID_SUBJECT: 'test',
  };
  const { outputText } = ts.transpileModule(readFileSync('app/lib/courses/dispatch.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const worker = {};
  new Function('exports', 'require', 'process', 'fetch', outputText)(
    worker,
    (k) => deps[k],
    { env },
    async (_, options) => {
      messages.push(JSON.parse(options.body).to[0]);
      return { ok: true };
    },
  );
  await worker.dispatch();
  assert.deepEqual(messages, []);
  Object.assign(tables.training_delivery[0], { email: true, push: true });
  await worker.dispatch();
  await worker.dispatch();
  assert.deepEqual(messages, ['learner@example.invalid', '/portal/courses']);
});
test('Course pushes are on by default for anyone with a registered phone; a saved choice wins', async () => {
  const pushed = [];
  const [row] = await enroll();
  tables.training_enrollments = [
    {
      ...row,
      assigned_at: new Date().toISOString(),
      training_courses: { ...tables.training_courses[0], content: { ...content, session: null } },
    },
  ];
  tables.registrations = [{ id: volunteer, review_status: 'approved', email: 'learner@example.invalid' }];
  tables.training_delivery = [];
  tables.tracking_entries = [{ kind: 'push', key: row.learner }];
  const local = {
    from(table) {
      if (table === 'training_dispatch') return { insert: () => ({}) };
      if (table === 'tracking_entries') {
        const q = db.from(table);
        const eq = q.eq;
        q.eq = (k, v) => (k === 'kind' ? ((q.kind = v), q) : eq(k, v));
        return q;
      }
      return db.from(table);
    },
  };
  const env = {
    COURSE_NOTIFICATIONS: 'live',
    TRACKING_MODE: 'live',
    TRACKING_VAPID_PUBLIC: 'test',
    TRACKING_VAPID_PRIVATE: 'test',
    TRACKING_VAPID_SUBJECT: 'test',
  };
  const { outputText } = ts.transpileModule(readFileSync('app/lib/courses/dispatch.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const run = async () => {
    const worker = {};
    new Function('exports', 'require', 'process', 'fetch', outputText)(
      worker,
      (k) =>
        ({
          './model': mocks['./model'],
          '@/app/lib/supabase/server': { getSupabaseAdmin: () => local },
          '@/app/lib/tracking/persistence': {
            withTracking: async (_, work) => work({ get: () => ({ endpoint: 'https://example.invalid' }) }),
          },
          'web-push': { default: { sendNotification: async (_, body) => pushed.push(JSON.parse(body).path) } },
        })[k],
      { env },
      async () => assert.fail('No email without opting in'),
    );
    await worker.dispatch();
  };
  await run();
  assert.deepEqual(pushed, ['/portal/courses']);
  tables.training_delivery = [{ learner: row.learner, email: false, push: false }];
  pushed.length = 0;
  await run();
  assert.deepEqual(pushed, []);
  // The learner's own page shows push as on until they turn it off.
  tables.training_delivery = [];
  const env2 = process.env.COURSE_NOTIFICATIONS;
  process.env.COURSE_NOTIFICATIONS = 'live';
  try {
    assert.deepEqual((await call(student)).delivery, { email: false, push: true });
  } finally {
    process.env.COURSE_NOTIFICATIONS = env2;
  }
});
test('Audience selection is manager-only, checked against the event and hidden from learners', async () => {
  const audience = {
    everyone: false,
    roles: ['Supervisor'],
    teams: [team],
    sectors: [],
    individuals: ['v:' + volunteer],
    automatic: true,
  };
  const draft = { action: 'save', event, content: { ...content, audience } };
  await call(supervisor, draft, 403);
  await call(boss, { ...draft, content: { ...content, audience: { ...audience, teams: [id()] } } }, 400);
  await call(
    boss,
    { ...draft, content: { ...content, audience: { ...audience, individuals: ['v:' + id()] } } },
    400,
  );
  await call(boss, draft);
  assert.deepEqual(tables.training_courses.at(-1).content.audience, audience);
  await enroll();
  tables.training_courses[0].content = { ...content, audience };
  for (const actor of [student, supervisor, zone]) {
    const view = await call(actor);
    assert.equal(view.courses.find((c) => c.id === courseId).content.audience, undefined);
  }
});
