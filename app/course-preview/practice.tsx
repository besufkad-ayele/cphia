'use client';

import { useState } from 'react';
import { Courses } from '@/components/courses/courses';
import {
  advance,
  recipients,
  standings,
  nextEdition,
  reschedule,
  scheduleChange,
  certificateChange,
  learningPath,
  prerequisitesMet,
  sessions,
  curriculum,
  online,
  publishError,
  type Course,
  type Enrollment,
  type Workspace,
} from '@/app/lib/courses/model';

const event = 'aicc-practice';
const team = 'welcome';
const people = [
  ['v:101', 'Abebe Kebede', 'Volunteer', 'SIM-101'],
  ['a:102', 'Miki Demo', 'Zone captain', 'SIM-102'],
  ['a:103', 'Selam Demo', 'Supervisor', 'SIM-103'],
  ['v:104', 'Rahel Demo', 'Volunteer', 'SIM-104'],
].map(([learner, name, role, code]) => ({
  learner,
  name,
  role,
  code,
  teams: [team],
  cohort_id: event,
  sector: 'Welcome desk',
}));
const roles = [{ learner: 'a:desk', name: 'Training desk', role: 'Admin' }, ...people];
const initial: Course = {
  id: 'orientation',
  cohort_id: event,
  status: 'published',
  revision: 1,
  author: 'desk',
  content: {
    title: 'AICC volunteer orientation',
    leaderboard: true,
    description: 'Welcome visitors, locate the information desk and practice the check-in procedure.',
    minutes: 15,
    language: 'English',
    instructor: 'Training team',
    deadline: '',
    mandatory: true,
    pass: 80,
    lessons: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        module: 'Getting started',
        title: 'Welcoming visitors',
        kind: 'Text',
        text: 'Greet each visitor and ask which session they are looking for. If you are unsure, walk them to the information desk for help.',
        url: '',
        download: false,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        module: 'Getting started',
        title: 'Visitor privacy',
        kind: 'Rules',
        text: 'Keep registration records private. Refer requests for attendee lists to your supervisor.',
        url: '',
        download: false,
      },
    ],
    quiz: [
      {
        question: 'Who handles a request for an attendee list?',
        options: ['A visitor', 'Your supervisor'],
        answer: 1,
      },
    ],
    session: {
      venue: 'AICC · Practice hall',
      start: '2026-11-24T09:00',
      end: '2026-11-24T11:00',
      requireOnline: true,
    },
  },
};
function enroll(course_id: string, learner: string): Enrollment {
  return {
    course_id,
    learner,
    id: course_id + '-' + learner,
    revision: 1,
    assigned_at: '2026-11-23T09:00:00Z',
    completed_at: null,
    reminded_at: null,
    certificate: null,
    progress: { done: {}, positions: {}, attempts: [] },
  };
}
function sample() {
  const courses: Course[] = [
    structuredClone(initial),
    {
      ...structuredClone(initial),
      id: 'briefing',
      status: 'draft',
      content: {
        ...structuredClone(initial.content),
        title: 'Welcome desk briefing',
        session: null,
        mandatory: false,
      },
    },
  ];
  const rows = people.map((p) => enroll(initial.id, p.learner));
  let block = false;
  return async (me: string, body?: Record<string, unknown>): Promise<Workspace> => {
    const actor = roles.find((r) => r.learner === me)!;
    const manage = actor.role === 'Admin',
      supervisor = actor.role === 'Supervisor',
      monitor = actor.role !== 'Volunteer';
    const permitted = people.filter(
      (p) => manage || (monitor && (p.role === 'Volunteer' || (supervisor && p.role === 'Zone captain'))),
    );
    const now = new Date().toISOString();
    if (body) {
      const course = courses.find((c) => c.id === body.id);
      if (body.action === 'save' && manage) {
        if (course && course.status !== 'draft') throw Error('Published content is locked.');
        const content = curriculum.parse(body.content);
        delete content.edition;
        if (course?.content.edition) content.edition = course.content.edition;
        if (course) course.content = content;
        else
          courses.unshift({
            id: crypto.randomUUID(),
            cohort_id: event,
            content,
            status: 'draft',
            revision: 1,
            author: 'desk',
          });
      } else if (body.action === 'policy' && manage) block = Boolean(body.block);
      else if (course && manage) {
        if (body.action === 'version') {
          const draft = {
            ...course,
            id: crypto.randomUUID(),
            revision: 1,
            status: 'draft' as const,
            content: nextEdition(course, courses),
          };
          courses.unshift(draft);
        }
        if (body.action === 'schedule')
          course.content = reschedule(
            course.content,
            Number(body.batch),
            scheduleChange.parse(body.schedule),
            now,
          );
        if (body.action === 'publish') {
          const message = publishError(course.content);
          if (message) throw Error(message);
          const path = learningPath(course, courses);
          course.status = 'published';
          for (const person of recipients(course.content.audience, course.cohort_id, people))
            for (const courseId of path)
              if (!rows.some((r) => r.course_id === courseId && r.learner === person.learner))
                rows.push(enroll(courseId, person.learner));
        }
        if (body.action === 'archive') {
          if (courses.some((t) => t.status === 'published' && t.content.prerequisites?.includes(course.id)))
            throw Error('Archive dependent courses first.');
          course.status = 'archived';
        }
        if (body.action === 'assign' && Array.isArray(body.learners)) {
          for (const courseId of learningPath(course, courses))
            for (const id of body.learners)
              if (!rows.some((r) => r.learner === id && r.course_id === courseId))
                rows.push(enroll(courseId, id));
        }
      } else {
        const r = rows.find((item) => item.id === body.id);
        if (!r) throw Error('Select a practice enrollment.');
        const c = courses.find((item) => item.id === r.course_id)!.content;
        if (body.action === 'rank' && r.learner === me && c.leaderboard) r.progress.ranked = !!body.ranked;
        else if (body.action === 'remind') r.reminded_at = now;
        else if (body.action === 'revoke' || body.action === 'reissue') {
          r.progress = certificateChange(r.progress, body.action, me, now, body.reason as string);
          if (body.action === 'reissue') r.certificate = 'DEMO ONLY · ' + crypto.randomUUID();
        } else if (!r.completed_at) {
          if (!prerequisitesMet(c, rows, r.learner)) throw Error('Complete prerequisite courses first.');
          if (body.action === 'book') {
            const cap = sessions(c)[Number(body.batch)]?.capacity;
            if (
              cap &&
              rows.filter((x) => x.course_id === r.course_id && x !== r && x.progress.batch === body.batch)
                .length >= cap
            )
              throw Error('Session full. Choose another session.');
          }
          r.progress = advance(c, r.progress, body as Parameters<typeof advance>[2], me, now);
          if (online(c, r.progress) && (!c.session || r.progress.attendance)) {
            r.completed_at = now;
            r.certificate = 'DEMO ONLY · ' + r.id;
          }
        }
      }
    }
    const visible = rows.filter((r) => r.learner === me || permitted.some((p) => p.learner === r.learner));
    return structuredClone({
      me,
      boards: Object.fromEntries(courses.map((c) => [c.id, standings(c, rows, me)])),
      name: actor.name,
      captain: actor.role === 'Zone captain',
      manage,
      author: manage,
      monitor,
      mark: manage || supervisor,
      people: permitted,
      rows: visible,
      courses: courses
        .filter((c) => manage || visible.some((r) => r.course_id === c.id))
        .map((c) => (manage ? c : { ...c, content: { ...c.content, audience: undefined } })),
      teams: [{ id: team, cohort_id: event, name: 'Welcome desk' }],
      events: [{ id: event, code: 'AICC practice', block_untrained: block }],
    });
  };
}
export function Practice() {
  const [session] = useState(sample);
  const [role, choose] = useState(roles[0]);
  return (
    <div className="min-w-0">
      <aside className="mb-6 rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
        <strong className="text-sm text-[#e7c15a]">Practice only · AICC</strong>
        <p className="my-2 text-sm text-zinc-300">
          Fictional records. Switch roles to follow a course. Refresh to reset. File uploads are disabled.
        </p>
        <div className="flex flex-wrap gap-2">
          {roles.map((p) => (
            <button
              key={p.learner}
              onClick={() => choose(p)}
              aria-pressed={role === p}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm aria-pressed:bg-[#e7c15a] aria-pressed:text-black"
            >
              {p.role === 'Volunteer' ? p.name : p.role}
            </button>
          ))}
        </div>
      </aside>
      <Courses
        key={role.learner}
        desk={role.role !== 'Volunteer'}
        practice={(body) => session(role.learner, body)}
      />
    </div>
  );
}
