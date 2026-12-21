import { z } from 'zod';

const link = z.string().max(2048).url().startsWith('https://').or(z.literal(''));
const lessonSchema = z.object({
  id: z.string().uuid(),
  module: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(150),
  kind: z.enum(['Text', 'Rules', 'Video', 'PDF', 'Audio', 'Link', 'Image']),
  text: z.string().max(30000),
  file: z
    .string()
    .regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|webm|mp3|pdf|png|jpg|webp)$/)
    .optional(),
  url: link,
  download: z.boolean(),
  preventSkip: z.boolean().optional(),
  requiredViewing: z.number().int().min(0).max(100).optional(),
});
export const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export const scheduleChange = z.object({
  venue: z.string().trim().min(1).max(200),
  start: z.string().max(16),
  end: z.string().max(16),
  cancelled: z.boolean(),
});
const sessionSchema = z.object({
  cancelled: z.boolean().optional(),
  updated: z.string().optional(),
  instructor: z.string().max(150).optional(),
  zone: point.extend({ radius: z.number().min(10).max(5000) }).optional(),
  venue: z.string().max(200),
  start: z.string().max(30),
  end: z.string().max(30),
  requireOnline: z.boolean(),
  capacity: z.number().int().min(0).max(100000).optional(),
  makeup: z.boolean().optional(),
});
export const audienceSchema = z.object({
  everyone: z.boolean(),
  roles: z.array(z.enum(['Volunteer', 'Zone captain', 'Supervisor'])).max(3),
  sectors: z.array(z.string().trim().min(1).max(200)).max(500),
  teams: z.array(z.string().min(1).max(40)).max(5000),
  individuals: z.array(z.string().min(1).max(40)).max(25000),
  automatic: z.boolean(),
});
export type Audience = z.infer<typeof audienceSchema>;
export const emptyAudience: Audience = {
  everyone: false,
  roles: [],
  sectors: [],
  teams: [],
  individuals: [],
  automatic: false,
};
export const curriculum = z.object({
  audience: audienceSchema.optional(),
  leaderboard: z.boolean().optional(),
  releaseNotes: z.string().trim().max(1200).optional(),
  edition: z
    .object({
      root: z.string().min(1).max(40),
      source: z.string().min(1).max(40),
      number: z.number().int().min(2),
      from: z.number().int().positive(),
    })
    .optional(),
  title: z.string().trim().min(1, 'Give the course a title.').max(150),
  description: z.string().max(3000),
  instructor: z.string().max(120),
  language: z.string().max(40),
  minutes: z.number().int().min(0).max(100000),
  mandatory: z.boolean(),
  deadline: z.string().date().or(z.literal('')),
  lessons: z.array(lessonSchema).max(100),
  quiz: z
    .array(
      z.object({
        type: z.enum(['choice', 'boolean', 'written']).optional(),
        explanation: z.string().max(1200).optional(),
        question: z.string().max(500),
        options: z.array(z.string().max(250)).min(2).max(6),
        answer: z.number().int().min(0).max(5),
      }),
    )
    .max(50),
  pass: z.number().int().min(1).max(100),
  minutesLimit: z.number().int().min(0).max(480).optional(),
  retryMinutes: z.number().int().min(0).max(10080).optional(),
  maxAttempts: z.number().int().min(0).max(100).optional(),
  shuffle: z.boolean().optional(),
  draw: z.number().int().min(0).max(50).optional(),
  prerequisites: z.array(z.string().min(1).max(40)).max(25).optional(),
  signatory: z.string().max(120).optional(),
  session: sessionSchema.nullable(),
  batches: z.array(sessionSchema).max(50).optional(),
});
export type Curriculum = z.infer<typeof curriculum>;
export const mediaTypes: Record<string, Record<string, string>> = {
  Video: { 'video/mp4': 'mp4', 'video/webm': 'webm' },
  Audio: { 'audio/mpeg': 'mp3' },
  PDF: { 'application/pdf': 'pdf' },
  Image: { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' },
};
/** The video id of a YouTube link, or null. A YouTube lesson plays in YouTube's own
 *  player, so how much of it was watched can't be measured. */
export function youtubeId(url: string) {
  const m = url.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}
export function mediaUrl(course: Course, lesson: Lesson, desk: boolean, download = false) {
  if (!lesson.file) return lesson.url;
  return (
    '/api/' +
    (desk ? 'admin' : 'portal') +
    '/courses?course=' +
    course.id +
    '&lesson=' +
    lesson.id +
    (download ? '&download=1' : '')
  );
}
export type Lesson = Curriculum['lessons'][number];
export type Course = {
  id: string;
  cohort_id: string;
  status: 'draft' | 'published' | 'archived';
  revision: number;
  content: Curriculum;
  author: string | null;
};
export type Person = {
  learner: string;
  cohort_id: string;
  name: string;
  code: string;
  sector: string;
  role: string;
  teams: string[];
};
export type Progress = {
  ranked?: boolean;
  done: Record<string, string>;
  positions: Record<string, number>;
  watched?: Record<string, Interval[]>;
  exam?: { start: string; questions: number[]; choices: number[][] };
  attempts: {
    at: string;
    score: number;
    pending?: boolean;
    questions?: number[];
    correct?: boolean[];
    responses?: (number | string)[];
    gradedBy?: string;
    expired?: boolean;
    seconds?: number;
  }[];
  batch?: number;
  viewing?: Record<string, { duration: number; played: number; skips?: number }>;
  revoked?: { at: string; by: string; reason: string };
  arrival?: { at: string; by: string; method: string };
  departure?: string;
  attendance?: { at: string; by: string; late?: boolean };
};
export type Enrollment = {
  id: string;
  learner: string;
  course_id: string;
  revision: number;
  progress: Progress;
  completed_at: string | null;
  certificate: string | null;
  reminded_at: string | null;
  assigned_at: string;
};
export type Workspace = {
  /** Supervisors may assign published courses to their own people. */
  assign?: boolean;
  boards?: Record<string, ReturnType<typeof standings>>;
  captain?: boolean;
  delivery?: { email: boolean; push: boolean };
  manage: boolean;
  author: boolean;
  monitor: boolean;
  mark: boolean;
  me: string;
  name: string;
  courses: Course[];
  people: Person[];
  rows: Enrollment[];
  events: { id: string; code: string; block_untrained: boolean }[];
  teams: { id: string; name: string; cohort_id: string }[];
};
export function publishError(c: Curriculum) {
  if (c.edition && !c.releaseNotes?.trim())
    return 'Describe the changes in Overview before publishing this version.';
  if ((c.draw ?? 0) > c.quiz.length) return 'Reduce the number of questions per attempt.';
  if (!c.lessons.length) return 'Add at least one lesson.';
  if (new Set(c.lessons.map((l) => l.id)).size !== c.lessons.length) return 'Each lesson needs its own ID.';
  for (const l of c.lessons)
    if (['Text', 'Rules'].includes(l.kind) ? !l.text.trim() : !l.url && !l.file)
      return 'Complete the content for ' + l.title + '.';
  if (
    c.quiz.some(
      (q) =>
        !q.question.trim() ||
        (q.type !== 'written' &&
          (!q.options[q.answer] ||
            q.options.some((o) => !o.trim()) ||
            new Set(q.options.map((s) => s.trim())).size !== q.options.length)),
    )
  )
    return 'Check the quiz questions, choices and correct answers.';
  for (const s of sessions(c)) {
    if (
      s &&
      (!s.venue.trim() ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s.start) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s.end) ||
        !Number.isFinite(Date.parse(s.start)) ||
        !Number.isFinite(Date.parse(s.end)) ||
        s.end <= s.start)
    )
      return 'Enter a venue and valid training times.';
  }
}
export function online(c: Curriculum, p: Progress) {
  return (
    c.lessons.every((l) => !!p.done[l.id]) &&
    (!c.quiz.length || p.attempts.some((a) => !a.pending && a.score >= c.pass))
  );
}
export function percent(c: Curriculum, p: Progress) {
  const steps = c.lessons.length + Number(!!c.quiz.length) + Number(!!c.session);
  const done =
    c.lessons.filter((l) => p.done[l.id]).length +
    Number(!!c.quiz.length && p.attempts.some((a) => !a.pending && a.score >= c.pass)) +
    Number(!!p.attendance && !!c.session);
  return Math.floor((100 * done) / Math.max(1, steps));
}
export type Interval = [number, number];
// Store normalized playback intervals, not the furthest playhead position.
export function mergePlayback(ranges: Interval[]) {
  const merged: Interval[] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    if (end <= start || start < 0 || end > 1) continue;
    const tail = merged.at(-1);
    if (tail && tail[1] >= start) tail[1] = Math.max(tail[1], end);
    else merged.push([start, end]);
  }
  return merged;
}
export function watchedPercent(ranges: Interval[]) {
  return Math.min(
    100,
    Math.floor(mergePlayback(ranges).reduce((n, [start, end]) => n + end - start, 0) * 100 + 1e-7),
  );
}
export function sessions(c: Curriculum) {
  return c.session ? [c.session, ...(c.batches ?? [])] : [];
}
export function booked(c: Curriculum, p: Progress) {
  return sessions(c)[p.batch ?? 0];
}
export function needsBooking(c: Curriculum) {
  return !!c.session && (!!c.batches?.length || !!c.session.capacity);
}
export function prerequisitesMet(c: Curriculum, rows: Enrollment[], learner: string) {
  return (c.prerequisites ?? []).every((id) =>
    rows.some((r) => r.course_id === id && r.learner === learner && !!r.completed_at),
  );
}
export function examWait(c: Curriculum, p: Progress, now: number) {
  const last = p.attempts.at(-1);
  if (last?.pending) return 'Awaiting instructor grading';
  if (c.maxAttempts && p.attempts.length >= c.maxAttempts) return 'Attempt limit reached';
  if (last && c.retryMinutes) {
    const until = Date.parse(last.at) + c.retryMinutes * 60000;
    if (until > now) return 'Retry in ' + Math.ceil((until - now) / 60000) + ' min';
  }
  return '';
}
function indices(n: number, shuffle = false) {
  const ids = Array.from({ length: n }, (_, i) => i);
  if (shuffle)
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[j], ids[i]] = [ids[i], ids[j]];
    }
  return ids;
}
export type TrainingAction = {
  action: string;
  lesson?: string;
  answers?: (number | string)[];
  position?: number;
  ranges?: Interval[];
  batch?: number;
  skips?: number;
  duration?: number;
  played?: number;
  method?: string;
  fix?: { lat: number; lng: number; accuracy: number };
};
export function advance(c: Curriculum, progress: Progress, input: TrainingAction, actor: string, at: string) {
  const p = structuredClone(progress),
    now = Date.parse(at);
  const s = booked(c, p);
  if (input.action === 'book') {
    if (
      input.batch === undefined ||
      !sessions(c)[input.batch] ||
      sessions(c)[input.batch].cancelled ||
      p.attendance ||
      p.arrival
    )
      throw Error('Choose an available session.');
    if (Date.parse(sessions(c)[input.batch].end + '+03:00') < now) throw Error('Session has ended.');
    p.batch = input.batch;
  } else if (['attend', 'arrive', 'depart', 'gps'].includes(input.action)) {
    if (!s || (needsBooking(c) && p.batch === undefined)) throw Error('Select a session first.');
    if (s.cancelled) throw Error('This session was cancelled.');
    if (s.requireOnline && !online(c, p)) throw Error('Complete online training first.');
    const start = Date.parse(s.start + '+03:00');
    if (!Number.isFinite(start) || start > now) throw Error('Attendance opens at the session start time.');
    if (input.action === 'depart' && !p.arrival) throw Error('Record arrival first.');
    if (input.action === 'gps') {
      const z = s.zone,
        f = input.fix;
      if (!z || !f || now > Date.parse(s.end + '+03:00') || p.arrival)
        throw Error('GPS check-in unavailable.');
      const meters = 111195 * Math.hypot(f.lat - z.lat, (f.lng - z.lng) * Math.cos((z.lat * Math.PI) / 180));
      if (meters + f.accuracy > z.radius)
        throw Error('Location uncertain or outside the venue. Ask your instructor to check you in.');
      p.arrival = { at, by: actor, method: 'GPS' };
      return p;
    }
    p.arrival ??= { at, by: actor, method: input.method ?? 'Manual' };
    if (input.action !== 'arrive') {
      p.attendance ??= { at, by: actor, late: Date.parse(p.arrival.at) > start + 900000 };
      if (input.action === 'depart') p.departure = at;
    }
  } else if (input.action === 'grade') {
    const last = p.attempts.at(-1);
    if (!last?.pending || !last.correct || !last.questions) throw Error('No pending answers.');
    const written = last.questions
      .map((q, i) => (c.quiz[q].type === 'written' ? i : -1))
      .filter((i) => i >= 0);
    if (input.answers?.length !== written.length || input.answers.some((v) => v !== 1 && v !== 0))
      throw Error('Grade every written answer.');
    written.forEach((i, j) => {
      last.correct![i] = input.answers![j] === 1;
    });
    last.pending = false;
    last.gradedBy = actor;
    last.score = Math.floor((100 * last.correct.filter(Boolean).length) / last.correct.length);
  } else if (input.action === 'quiz' || input.action === 'begin') {
    if (!c.quiz.length || !c.lessons.every((l) => p.done[l.id]))
      throw Error('Finish all lessons before the quiz.');
    if (online(c, p)) throw Error('Assessment already passed.');
    const reason = examWait(c, p, now);
    if (reason) throw Error(reason);
    if (input.action === 'begin') {
      if (!p.exam) {
        const questions = indices(c.quiz.length, c.shuffle || !!c.draw).slice(0, c.draw || c.quiz.length);
        p.exam = {
          start: at,
          questions,
          choices: questions.map((i) => indices(c.quiz[i].options.length, c.shuffle)),
        };
      }
      return p;
    }
    if (!p.exam && (c.minutesLimit || c.draw || c.shuffle || c.maxAttempts || c.retryMinutes))
      throw Error('Start the assessment first.');
    const questions = p.exam?.questions ?? indices(c.quiz.length);
    const seconds = p.exam ? Math.floor((now - Date.parse(p.exam.start)) / 1000) : 0;
    const expired = !!c.minutesLimit && seconds >= 60 * c.minutesLimit;
    const responses = input.answers ?? [];
    if (
      !expired &&
      (responses.length !== questions.length ||
        questions.some((n, i) => {
          const v = responses[i];
          return c.quiz[n].type === 'written'
            ? typeof v !== 'string' || !v.trim()
            : typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= c.quiz[n].options.length;
        }))
    )
      throw Error('Answer every question.');
    const pending = !expired && questions.some((n) => c.quiz[n].type === 'written');
    const correct = questions.map((n, i) => !expired && c.quiz[n].answer === responses[i]);
    p.attempts.push({
      at,
      seconds,
      questions,
      correct,
      pending,
      expired,
      responses: expired ? [] : responses,
      score: pending ? 0 : Math.floor((100 * correct.filter(Boolean).length) / questions.length),
    });
    delete p.exam;
  } else {
    const l = c.lessons.find((l) => l.id === input.lesson);
    if (!l) throw Error('Unknown lesson.');
    if (l.kind === 'Video') {
      if (input.duration && input.played !== undefined) {
        p.viewing ??= {};
        p.viewing[l.id] = {
          skips: (p.viewing[l.id]?.skips ?? 0) + (input.skips ?? 0),
          duration: input.duration,
          played: (p.viewing[l.id]?.played ?? 0) + input.played,
        };
      }
      p.watched ??= {};
      const merged = mergePlayback([...(p.watched[l.id] ?? []), ...(input.ranges ?? [])]);
      if (merged.length > 512) throw Error('Play the video continuously to save progress.');
      p.watched[l.id] = merged;
      if (input.action === 'finish' && !(!l.file && youtubeId(l.url)) && watchedPercent(merged) < (l.requiredViewing ?? 0))
        throw Error('Watch at least ' + l.requiredViewing + '% of the video before completing this lesson.');
    }
    if (input.action === 'position' && l.kind === 'Video' && input.position !== undefined)
      p.positions[l.id] = input.position;
    else if (input.action === (l.kind === 'Rules' ? 'accept' : 'finish')) p.done[l.id] ??= at;
    else throw Error('Use the appropriate lesson action.');
  }
  return p;
}

export function learningPath(course: Course, courses: Course[]) {
  const ids = new Set<string>();
  function visit(item: Course) {
    if (ids.has(item.id)) return;
    ids.add(item.id);
    for (const id of item.content.prerequisites ?? []) {
      const dependency = courses.find(
        (t) => t.id === id && t.status === 'published' && t.cohort_id === course.cohort_id,
      );
      if (!dependency || id === course.id) throw Error('Choose published prerequisites from this event.');
      visit(dependency);
    }
  }
  visit(course);
  return [...ids];
}
export function certificateChange(p: Progress, action: string, by: string, at: string, reason?: string) {
  const progress = structuredClone(p);
  if (action === 'revoke' && reason?.trim() && !progress.revoked)
    progress.revoked = { by, at, reason: reason.trim() };
  else if (action === 'reissue' && progress.revoked) delete progress.revoked;
  else throw Error('Check the certificate status and reason.');
  return progress;
}

export function trainingNotices(course: Course, row: Enrollment, now: number, role = 'Learner') {
  const c = course.content,
    p = row.progress;
  const alerts: { key: string; text: string }[] = [];
  const add = (key: string, text: string) =>
    alerts.push({ key: row.id + '-' + key, text: c.title + ' · ' + text });
  if (row.completed_at) return alerts;
  if (course.status === 'archived') {
    if (role === 'Learner' && c.session && !p.attendance)
      add('cancel', 'Training archived. Session no longer active.');
    return alerts;
  }
  if (course.status !== 'published') return alerts;
  const hours = (Date.parse(c.deadline + 'T23:59:59+03:00') - now) / 3600000;
  if (role !== 'Learner') {
    const threshold = role === 'Admin' ? 48 : role === 'Supervisor' ? 24 : 0;
    if (hours < -threshold) add('escalation', 'Overdue by ' + Math.ceil(-hours) + ' h');
    if (role === 'Admin' && p.attempts.at(-1)?.pending) add('grading', 'Written answers need grading');
    return alerts;
  }
  if (now - Date.parse(row.assigned_at) < 86400000)
    add(
      'new',
      c.lessons.some((l) => l.kind === 'Rules')
        ? 'New assignment with rules to acknowledge'
        : 'New assignment',
    );
  if (row.reminded_at && now - Date.parse(row.reminded_at) < 86400000)
    add('manual' + row.reminded_at, 'Reminder from your training lead');
  if (hours < 0) add('overdue', 'Deadline passed');
  else {
    const stage = [2, 24, 48, 72].find((h) => hours <= h);
    if (stage) add('due' + stage, 'Due within ' + stage + ' hours');
  }
  const last = p.attempts.at(-1);
  if (last && !last.pending && last.score < c.pass)
    add('retry' + p.attempts.length, 'Quiz below passing score. Review your results.');
  const s = booked(c, p);
  if (s && !p.attendance) {
    if (needsBooking(c) && p.batch === undefined) add('booking', 'Choose a physical session');
    else {
      if (s.cancelled) {
        add('cancel' + s.updated, 'Session cancelled · ' + s.venue + '. Check for a replacement.');
        return alerts;
      }
      if (
        s.updated &&
        Date.parse(s.updated) > Date.parse(row.assigned_at) &&
        now - Date.parse(s.updated) < 48 * 3600000
      )
        add(
          'changed' + s.updated,
          'Session rescheduled · ' + s.venue + ' · ' + s.start.replace('T', ' ') + ' EAT',
        );
      const time = (Date.parse(s.start + '+03:00') - now) / 3600000;
      if (time > 0 && time <= 24)
        add(
          'visit' + s.start + (time <= 2 ? 'soon' : 'day'),
          s.venue + ' · ' + s.start.replace('T', ' ') + ' EAT',
        );
    }
  }
  return alerts;
}

export function reschedule(
  c: Curriculum,
  batch: number,
  change: z.infer<typeof scheduleChange>,
  now: string,
) {
  const slots = sessions(c),
    slot = slots[batch];
  if (!slot || Date.parse(slot.start + '+03:00') <= Date.parse(now))
    throw Error('Only upcoming sessions can be changed.');
  if (Date.parse(change.start + '+03:00') <= Date.parse(now)) throw Error('Choose a future start.');
  slots[batch] = { ...slot, ...change, updated: now };
  const next = { ...c, session: slots[0], batches: slots.slice(1) };
  const reason = publishError(next);
  if (reason) throw Error(reason);
  return next;
}

export function editionOf(course: Course) {
  return course.content.edition?.number ?? 1;
}
export function seriesOf(course: Course) {
  return course.content.edition?.root ?? course.id;
}
export function historyOf(course: Course, catalog: Course[]) {
  return catalog
    .filter((item) => seriesOf(item) === seriesOf(course) && course.cohort_id === item.cohort_id)
    .sort((a, b) => editionOf(b) - editionOf(a));
}
export function nextEdition(source: Course, catalog: Course[]) {
  if (source.status === 'draft') throw Error('Publish the draft before creating a revision.');
  const history = historyOf(source, catalog);
  if (history.some((t) => t.status === 'draft'))
    throw Error('An editable version already exists. Open its draft.');
  const c = structuredClone(source.content);
  c.edition = {
    root: seriesOf(source),
    number: editionOf(history[0] ?? source) + 1,
    source: source.id,
    from: editionOf(source),
  };
  c.releaseNotes = '';
  delete c.audience;
  for (const slot of sessions(c)) delete slot.updated;
  return c;
}
export function rewards(c: Curriculum, row: Enrollment) {
  const p = row.progress;
  const lessons = c.lessons.filter((l) => !!p.done[l.id]).length;
  const passed = c.quiz.length > 0 && p.attempts.some((t) => !t.pending && !t.expired && t.score >= c.pass);
  const perfect = passed && p.attempts.some((t) => !t.pending && !t.expired && t.score === 100);
  const attended = !!c.session && !!p.attendance;
  const completed = !!row.completed_at;
  const badges = [
    lessons > 0 && 'First step',
    c.lessons.some((l) => l.kind === 'Rules') &&
      c.lessons.every((l) => l.kind !== 'Rules' || p.done[l.id]) &&
      'Rules ready',
    perfect && 'Perfect score',
    attended && 'In person',
    completed && 'Course complete',
  ].filter((s): s is string => !!s);
  return {
    badges,
    points: lessons * 10 + Number(passed) * 25 + Number(attended) * 25 + Number(completed) * 50,
  };
}
export function achievements(courses: Course[], rows: Enrollment[]) {
  const byId = new Map(courses.map((c) => [c.id, c]));
  const best = new Map<string, number>(),
    finished = new Set<string>(),
    badges = new Set<string>();
  for (const row of rows) {
    const course = byId.get(row.course_id);
    if (!course) continue;
    const result = rewards(course.content, row),
      id = seriesOf(course);
    best.set(id, Math.max(best.get(id) ?? 0, result.points));
    result.badges.forEach((b) => badges.add(b));
    if (row.completed_at) finished.add(id);
  }
  for (const n of [3, 5, 10, 25]) if (finished.size >= n) badges.add(n + ' courses');
  const points = [...best.values()].reduce((a, b) => a + b, 0);
  return {
    points,
    badges: [...badges],
    level: 1 + Math.floor(points / 100),
    remaining: 100 - (points % 100),
  };
}
export function standings(c: Course, rows: Enrollment[], me: string) {
  if (!c.content.leaderboard || c.status !== 'published') return [];
  const entries = rows.filter((r) => r.course_id === c.id && r.progress.ranked);
  if (!entries.some((r) => r.learner === me)) return [];
  const scores = entries
    .map((r) => ({ self: r.learner === me, points: rewards(c.content, r).points }))
    .sort((a, b) => b.points - a.points);
  let rank = 0;
  return scores
    .map((s, i) => {
      if (i === 0 || scores[i - 1].points !== s.points) rank = i + 1;
      return { ...s, rank };
    })
    .filter((s, i) => i < 10 || s.self);
}

export function hasAudience(a?: Audience) {
  return (
    !!a && !!(a.everyone || a.roles.length || a.sectors.length || a.teams.length || a.individuals.length)
  );
}
export function recipients(a: Audience | undefined, event: string, people: Person[]) {
  if (!a) return [];
  const individual = new Set(a.individuals),
    roles = new Set<string>(a.roles),
    sectors = new Set(a.sectors),
    teams = new Set(a.teams);
  return [
    ...new Map(
      people
        .filter(
          (p) =>
            p.cohort_id === event &&
            (a.everyone ||
              roles.has(p.role) ||
              sectors.has(p.sector) ||
              p.teams.some((t) => teams.has(t)) ||
              individual.has(p.learner)),
        )
        .map((p) => [p.learner, p]),
    ).values(),
  ];
}
export function audienceSummary(a?: Audience) {
  if (!a || !hasAudience(a)) return 'Manual assignment';
  if (a.everyone) return 'Everyone';
  return [
    ...a.roles.map((r) => r + 's'),
    ...(
      [
        ['sector', a.sectors.length],
        ['team', a.teams.length],
        ['individual', a.individuals.length],
      ] as const
    )
      .filter(([, n]) => n > 0)
      .map(([label, n]) => n + ' ' + label + (n === 1 ? '' : 's')),
  ].join(' · ');
}

export type FollowUp = {
  course: { id: string; title: string; deadline: string };
  total: number;
  groups: {
    team: string | null;
    teamName: string;
    captain: string | null;
    people: { learner: string; name: string; reminded: string | null }[];
  }[];
}[];
export function isOverdue(c: Course, now: number) {
  return (
    c.status === 'published' &&
    c.content.mandatory &&
    !!c.content.deadline &&
    Date.parse(c.content.deadline + 'T23:59:59+03:00') < now
  );
}
/**
 * Overdue mandatory training, grouped by team and then by the captain each volunteer reports to.
 * Captains and supervisors who are overdue themselves are listed under "Leads". Only people
 * in `people` count, so a lead sees only their own.
 */
export function overdueGroups(
  courses: Course[],
  rows: Pick<Enrollment, 'course_id' | 'learner' | 'completed_at' | 'reminded_at'>[],
  people: Person[],
  captains: Map<string, string>,
  teamNames: Map<string, string>,
  now: number,
): FollowUp {
  const directory = new Map(people.map((p) => [p.cohort_id + p.learner, p]));
  const out: FollowUp = [];
  for (const c of courses.filter((x) => isOverdue(x, now))) {
    const groups = new Map<string, FollowUp[number]['groups'][number]>();
    for (const r of rows) {
      if (r.course_id !== c.id || r.completed_at) continue;
      const person = directory.get(c.cohort_id + r.learner);
      if (!person) continue;
      const team = person.teams.find((t) => teamNames.has(t)) ?? null;
      const captain = person.role === 'Volunteer' ? (team && captains.get(team + ':' + r.learner)) || null : 'Leads';
      const key = team + '|' + captain;
      const group = groups.get(key) ?? {
        team,
        teamName: (team && teamNames.get(team)) || 'No team',
        captain,
        people: [],
      };
      group.people.push({ learner: r.learner, name: person.name, reminded: r.reminded_at ?? null });
      groups.set(key, group);
    }
    const list = [...groups.values()]
      .map((g) => ({ ...g, people: g.people.sort((a, b) => a.name.localeCompare(b.name)) }))
      .sort((a, b) => b.people.length - a.people.length || a.teamName.localeCompare(b.teamName));
    const total = list.reduce((n, g) => n + g.people.length, 0);
    if (total) out.push({ course: { id: c.id, title: c.content.title, deadline: c.content.deadline }, total, groups: list });
  }
  return out;
}
