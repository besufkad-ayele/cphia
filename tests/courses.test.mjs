import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, curriculum, online, percent, publishError, mediaUrl } from '../app/lib/courses/model.ts';
import { cleanPermissions, hasCapability, featureForAdminPath } from '../app/lib/admin/permissions.ts';

const rules = crypto.randomUUID(),
  video = crypto.randomUUID();
const course = curriculum.parse({
  title: 'AICC practice',
  description: '',
  instructor: '',
  language: 'English',
  minutes: 10,
  mandatory: true,
  deadline: '',
  lessons: [
    {
      id: rules,
      module: 'Start',
      title: 'Code',
      kind: 'Rules',
      text: 'Be on time',
      url: '',
      download: false,
    },
    {
      id: video,
      module: 'Start',
      title: 'Orientation',
      kind: 'Video',
      text: '',
      url: 'https://example.com/video.mp4',
      download: false,
    },
  ],
  quiz: [{ question: 'First step?', options: ['Wait', 'Check in'], answer: 1 }],
  pass: 80,
  session: { venue: 'AICC', start: '2026-01-01T09:00', end: '2026-01-01T10:00', requireOnline: true },
});
const initial = { done: {}, positions: {}, attempts: [] };
const at = '2026-01-01T06:00:00Z';
const step = (p, action, fields = {}, c = course) => advance(c, p, { action, ...fields }, 'test', at);
test('Publishing requires valid materials, quiz and session', () => {
  assert.equal(publishError(course), undefined);
  for (const change of [
    { lessons: [] },
    { lessons: [course.lessons[0], course.lessons[0]] },
    { lessons: [{ ...course.lessons[1], url: '' }] },
    { session: { ...course.session, end: course.session.start } },
    { quiz: [{ ...course.quiz[0], answer: 3 }] },
  ])
    assert.ok(publishError({ ...course, ...change }));
  assert.equal(
    curriculum.safeParse({ ...course, lessons: [{ ...course.lessons[1], url: 'javascript:void(0)' }] })
      .success,
    false,
  );
});
test('Rules require acknowledgment and preserve original timestamp', () => {
  assert.throws(() => step(initial, 'finish', { lesson: rules }));
  const p = step(initial, 'accept', { lesson: rules });
  assert.equal(advance(course, p, { action: 'accept', lesson: rules }, 'test', 'later').done[rules], at);
  assert.equal(percent(course, p), 25);
  assert.deepEqual(initial.done, {});
});
test('A playback bookmark does not complete a lesson', () => {
  const p = step(initial, 'position', { lesson: video, position: 30 });
  assert.equal(p.positions[video], 30);
  assert.equal(percent(course, p), 0);
  assert.throws(() => step(initial, 'position', { lesson: rules, position: 42 }));
});
test('Online prerequisite, quiz failure, retake, and physical attendance', () => {
  assert.throws(() => step(initial, 'quiz', { answers: [1] }));
  let p = step(step(initial, 'accept', { lesson: rules }), 'finish', { lesson: video });
  p = step(p, 'quiz', { answers: [0] });
  assert.equal(online(course, p), false);
  assert.throws(() => step(p, 'attend'));
  p = step(p, 'quiz', { answers: [1] });
  assert.equal(online(course, p), true);
  assert.equal(p.attempts.length, 2);
  assert.equal(percent(course, p), 75);
  assert.throws(() => advance(course, p, { action: 'attend' }, 'test', '2026-01-01T05:59:00Z'));
  p = step(p, 'attend');
  assert.equal(percent(course, p), 100);
  assert.equal(p.attendance.by, 'test');
});
test('Optional prerequisite permits attendance before lessons', () => {
  const p = step(initial, 'attend', {}, { ...course, session: { ...course.session, requireOnline: false } });
  assert.equal(percent(course, p), 25);
  assert.equal(online(course, p), false);
});
test('No assessment or physical session is required for a reading-only course', () => {
  const c = { ...course, quiz: [], session: null, lessons: [course.lessons[0]] };
  const p = step(initial, 'accept', { lesson: rules }, c);
  assert.equal(online(c, p), true);
  assert.equal(percent(c, p), 100);
});
test('New course permission grants learning only by default', () => {
  const session = { role: 'admin', permissions: cleanPermissions(['courses']) };
  assert.equal(featureForAdminPath('/admin/courses'), 'courses');
  assert.ok(hasCapability(session, 'courses.learn'));
  for (const action of ['manage', 'monitor', 'author', 'attendance'])
    assert.equal(hasCapability(session, 'courses.' + action), false);
});
test('Private media uses the viewer’s authenticated route', () => {
  const lesson = { ...course.lessons[1], file: 'example' };
  assert.match(mediaUrl({ id: 'id' }, lesson, false), /^\/api\/portal\/courses\?/);
  assert.match(mediaUrl({ id: 'id' }, lesson, true, true), /^\/api\/admin\/courses\?.*download=1$/);
});
test('Seeking to the end and replaying the same segment do not satisfy required viewing', () => {
  const c = { ...course, lessons: [{ ...course.lessons[1], requiredViewing: 90 }] };
  let p = step(
    initial,
    'position',
    {
      lesson: video,
      position: 119,
      ranges: [
        [0, 0.4],
        [0.98, 1],
      ],
    },
    c,
  );
  assert.throws(() => step(p, 'finish', { lesson: video, ranges: [[0.1, 0.4]] }, c), /Watch at least 90%/);
  p = step(p, 'finish', { lesson: video, ranges: [[0.4, 0.88]] }, c);
  assert.equal(p.done[video], at);
  assert.deepEqual(p.watched[video], [
    [0, 0.88],
    [0.98, 1],
  ]);
});

import { trainingNotices, prerequisitesMet, learningPath } from '../app/lib/courses/model.ts';
const ready = { ...initial, done: { [rules]: at, [video]: at } };
test('A timed quiz survives refresh, counts expiration and enforces limits', () => {
  const c = { ...course, minutesLimit: 1, maxAttempts: 1, draw: 1, shuffle: true };
  const started = step(ready, 'begin', {}, c);
  assert.deepEqual(step(started, 'begin', {}, c), started);
  assert.throws(() => step(ready, 'quiz', { answers: [1] }, c), /Start/);
  const failed = advance(c, started, { action: 'quiz', answers: [1] }, 'learner', '2026-01-01T06:01:00Z');
  assert.equal(failed.attempts[0].expired, true);
  assert.equal(online(c, failed), false);
  assert.throws(() => step(failed, 'begin', {}, c), /limit/);
});
test('Quiz cooldown and randomized bank preserve original option IDs', () => {
  const c = {
    ...course,
    retryMinutes: 30,
    shuffle: true,
    quiz: [...course.quiz, { question: 'Ready?', type: 'boolean', options: ['True', 'False'], answer: 0 }],
  };
  const started = step(ready, 'begin', {}, c);
  const answers = started.exam.questions.map((n) => c.quiz[n].answer);
  assert.ok(online(c, step(started, 'quiz', { answers }, c)));
  const failed = step(started, 'quiz', { answers: answers.map((v) => 1 - v) }, c);
  assert.throws(() => step(failed, 'begin', {}, c), /Retry/);
});
test('Booking and GPS only record arrival and discard location', () => {
  const c = {
    ...course,
    batches: [
      { ...course.session, zone: { lat: 9, lng: 38, radius: 100 }, makeup: true, requireOnline: false },
    ],
  };
  assert.throws(() => step(initial, 'arrive', {}, c), /Select/);
  const booked = step(initial, 'book', { batch: 1 }, c);
  assert.throws(() => step(booked, 'gps', { fix: { lat: 10, lng: 38, accuracy: 10 } }, c), /outside/);
  const entered = step(booked, 'gps', { fix: { lat: 9, lng: 38, accuracy: 10 } }, c);
  assert.deepEqual(entered.arrival, { at, by: 'test', method: 'GPS' });
  assert.equal(entered.attendance, undefined);
  assert.throws(() => step(entered, 'book', { batch: 0 }, c));
  assert.ok(step(entered, 'depart', {}, c).attendance);
});
test('Paths include dependencies once, require learner completion and reject cycles', () => {
  const first = { id: 'a', cohort_id: 'test', status: 'published', content: course };
  const next = { ...first, id: 'b', content: { ...course, prerequisites: ['a'] } };
  assert.deepEqual(learningPath(next, [first]), ['b', 'a']);
  const rows = [{ course_id: 'a', learner: 'v', completed_at: at }];
  assert.equal(prerequisitesMet(next.content, rows, 'someone'), false);
  assert.equal(prerequisitesMet(next.content, rows, 'v'), true);
  assert.throws(() => learningPath(next, [{ ...first, content: { ...course, prerequisites: ['b'] } }, next]));
});
test('Reminders follow EAT deadlines, escalating after 24 and 48 hours', () => {
  const c = { status: 'published', content: { ...course, deadline: '2026-01-01', session: null } };
  const row = { id: 'r', progress: initial, assigned_at: at };
  const now = Date.parse('2026-01-01T21:00:00Z');
  const alerts = (role, h) => trainingNotices(c, row, now + h * 3600000, role);
  assert.ok(alerts('Learner', -1).some((a) => a.text.includes('2 hours')));
  assert.equal(alerts('Zone captain', 0).length, 1);
  assert.equal(alerts('Supervisor', 23).length, 0);
  assert.equal(alerts('Supervisor', 24).length, 1);
  assert.equal(alerts('Admin', 47).length, 0);
  assert.equal(alerts('Admin', 48).length, 1);
  assert.deepEqual(trainingNotices(c, { ...row, completed_at: at }, now), []);
});
import { reschedule } from '../app/lib/courses/model.ts';
test('Only future sessions can change and cancellations stop bookings', () => {
  const now = '2025-12-31T06:00:00Z';
  const c = reschedule(course, 0, { ...course.session, cancelled: true }, now);
  assert.throws(() => advance(c, initial, { action: 'book', batch: 0 }, 'v', now), /available/);
  assert.throws(() => reschedule(c, 0, { ...course.session, cancelled: false }, at), /upcoming/);
  const alerts = trainingNotices(
    { content: c, status: 'published' },
    { id: 'id', progress: initial },
    Date.parse(now),
  );
  assert.ok(alerts.some((a) => a.text.includes('cancelled')));
});
import { rewards, achievements, standings } from '../app/lib/courses/model.ts';
test('Points ignore failed and pending attempts, repeated completions and restored editions', () => {
  const c = { id: 'c', content: course };
  const copy = { id: 'copy', content: { ...course, edition: { root: 'c', number: 2 } } };
  const row = {
    course_id: 'c',
    progress: { ...ready, attempts: [{ score: 0 }, { score: 100, pending: true }] },
  };
  assert.equal(rewards(course, row).points, 20);
  const done = {
    ...row,
    completed_at: at,
    progress: { ...ready, attendance: { at }, attempts: [{ score: 100 }, { score: 100 }] },
  };
  const result = achievements([c, copy], [done, { ...done, course_id: 'copy' }]);
  assert.equal(result.points, 120);
  assert.equal(result.level, 2);
  assert.ok(result.badges.includes('Perfect score'));
  assert.deepEqual(
    standings(
      { ...c, status: 'published' },
      [{ ...done, learner: 'v', progress: { ...done.progress, ranked: true } }],
      'v',
    ),
    [],
  );
});
import { recipients, emptyAudience, nextEdition } from '../app/lib/courses/model.ts';
test('Target Audience uses a union within one event and new editions reset recipients', () => {
  const people = ['Volunteer', 'Zone captain', 'Supervisor', 'Volunteer'].map((role, i) => ({
    role,
    cohort_id: i === 3 ? 'b' : 'a',
    learner: String(i),
    sector: 'Desk',
    teams: i === 2 ? [] : ['t'],
  }));
  const match = (patch) => recipients({ ...emptyAudience, ...patch }, 'a', people).map((p) => p.learner);
  assert.deepEqual(match({}), []);
  assert.deepEqual(match({ everyone: true }), ['0', '1', '2']);
  assert.deepEqual(match({ roles: ['Volunteer'] }), ['0']);
  assert.deepEqual(match({ roles: ['Supervisor', 'Zone captain'] }), ['1', '2']);
  assert.deepEqual(match({ teams: ['t'], individuals: ['1', '3'] }), ['0', '1']);
  assert.deepEqual(match({ sectors: ['Desk'] }), ['0', '1', '2']);
  const source = {
    id: 'orig',
    status: 'published',
    content: { ...course, audience: { ...emptyAudience, everyone: true } },
  };
  assert.equal(nextEdition(source, [source]).audience, undefined);
});
