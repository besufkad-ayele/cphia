'use client';
import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/admin/console';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { BookOpen, GraduationCap, Plus, UsersRound } from 'lucide-react';
import { Versions, Milestones, Score } from './milestones';
import { Readiness } from './insights';
import { Reminders } from './reminders';
import {
  mediaUrl,
  hasAudience,
  audienceSummary,
  recipients,
  editionOf,
  sessions,
  booked,
  needsBooking,
  prerequisitesMet,
  percent,
  type Workspace,
  type Course,
} from '@/app/lib/courses/model';
import { Editor } from './editor';
import { Learner } from './learner';
import { Report } from './report';
import { FollowUp } from './followup';
import './courses.css';

export type Send = (body: Record<string, unknown>) => Promise<boolean>;
export function Courses({
  desk,
  practice,
}: {
  desk: boolean;
  practice?: (body?: Record<string, unknown>) => Promise<Workspace>;
}) {
  const [data, set] = useState<Workspace>(),
    [busy, wait] = useState(false),
    [error, warn] = useState(''),
    [notice, notify] = useState('');
  const [tab, change] = useState(''),
    [editing, edit] = useState<Course | null | undefined>(),
    [focus, select] = useState('');
  const endpoint = desk ? '/api/admin/courses' : '/api/portal/courses';
  const request = useCallback(
    async (body?: Record<string, unknown>) => {
      if (practice) return practice(body);
      const res = await fetch(
        endpoint,
        body
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
          : { cache: 'no-store' },
      );
      if (res.status === 401) {
        window.location.assign(desk ? '/admin/login' : '/portal/login');
        throw Error('Sign in to view courses.');
      }
      const result = await res.json();
      if (!res.ok) throw Error(result.message || 'Unable to load courses.');
      return result;
    },
    [desk, endpoint, practice],
  );
  useEffect(() => {
    let live = true;
    request()
      .then((d) => {
        if (live) set(d);
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [request]);
  const send: Send = async (body) => {
    warn('');
    notify('');
    wait(true);
    try {
      const response = await request(body);
      try {
        const fresh: Workspace = await request();
        set(fresh);
        if (body.action === 'version') {
          const draft = fresh.courses.find(
            (c) =>
              c.status === 'draft' &&
              (practice ? c.content.edition?.source === body.id : c.id === response.id),
          );
          if (draft) edit(draft);
        }
      } catch {
        warn('Saved. Refresh to see the latest data.');
        return true;
      }
      if (body.action !== 'position')
        notify(body.action === 'remind' ? 'Reminder posted in My courses.' : 'Changes saved.');
      return true;
    } catch (e) {
      warn((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  };
  if (!data)
    return (
      <div role="status" className="p-5">
        {error || 'Loading courses…'} {error && <button onClick={() => location.reload()}>Retry</button>}
      </div>
    );
  const { manage, author, monitor, mark, courses, rows, me, events } = data;
  const canReport = monitor || mark;
  const tabs = [
    ...(author ? ['Course library'] : []),
    'My courses',
    ...(canReport ? ['Team training'] : []),
    ...(manage ? ['Deployment'] : []),
  ];
  const active = tab || tabs[0];
  const mine = rows.filter((r) => r.learner === me);
  const today = new Date(Date.now() + 10800000).toISOString().slice(0, 10);
  const selected = courses.find((c) => c.id === focus);
  const personal = mine.find((r) => r.course_id === focus);
  const options = courses.filter(
    (c) =>
      c.status !== 'draft' &&
      (manage ||
        (data.assign && c.status === 'published') ||
        rows.some((r) => r.learner !== me && r.course_id === c.id)),
  );
  const report = options.find((c) => c.id === focus) || options[0];
  const library = courses.filter((c) => manage || c.author === me.slice(2));
  function navigate(name: string, id = '') {
    change(name);
    select(id);
    warn('');
    notify('');
  }
  return (
    <div className={'training stack ' + (desk ? 'desk-courses' : 'portal-courses')}>
      {desk ? (
        <PageHeader
          kicker="TRAINING"
          title="Courses"
          description={
            editing !== undefined
              ? 'Set up the course, choose participants and save a draft.'
              : author
                ? 'Create courses, assign training and monitor progress.'
                : 'Review your courses and track training progress.'
          }
        >
          {author && editing === undefined && active === 'Course library' && (
            <Button className="h-11" disabled={!events.length} onClick={() => edit(null)}>
              <Plus />
              New course
            </Button>
          )}
        </PageHeader>
      ) : (
        <header>
          <p className="text-xs uppercase tracking-wide text-zinc-500">Volunteer portal</p>
          <h1 className="font-display text-3xl text-white">Courses</h1>
        </header>
      )}
      {editing === undefined && tabs.length > 1 && (
        <nav aria-label="Course sections" className="actions course-navigation">
          {tabs.map((t) => (
            <button key={t} aria-pressed={active === t} onClick={() => navigate(t)}>
              {t}
            </button>
          ))}
        </nav>
      )}
      {(error || busy || notice) && (
        <div role="status" className={'feedback ' + (error ? 'problem' : '')}>
          {error || (busy ? 'Saving…' : notice)}
          {!busy && (
            <button
              aria-label="Dismiss"
              onClick={() => {
                warn('');
                notify('');
              }}
            >
              ×
            </button>
          )}
        </div>
      )}
      {editing === undefined && !personal && <Reminders data={data} send={send} />}
      <fieldset className="stack" disabled={busy}>
        {editing !== undefined ? (
          <Editor
            practice={!!practice}
            data={data}
            course={editing ?? undefined}
            send={send}
            close={() => edit(undefined)}
          />
        ) : active === 'Course library' ? (
          <>
            <div className="stats">
              {['draft', 'published', 'archived'].map((status) => (
                <div key={status}>
                  <strong>{library.filter((c) => c.status === status).length}</strong>
                  {status}
                </div>
              ))}
            </div>
            {!library.length && (
              <div data-slot="card" className="panel empty">
                <BookOpen />
                <h2>Build your first course</h2>
                <p>
                  {events.length
                    ? 'Start with a lesson, then add an assessment or a practical session.'
                    : 'An assigned event is required before you can create a draft.'}
                </p>
              </div>
            )}
            <div className="grid gap-3 lg:grid-cols-2 items-start">
              {library.map((course) => {
                const c = course.content,
                  action = (action: string) => send({ action, id: course.id, revision: course.revision });
                return (
                  <Card key={course.id}>
                    <CardContent className="stack">
                      <div className="row">
                        <small>
                          {events.find((e) => e.id === course.cohort_id)?.code} · {course.status}
                        </small>
                        <p>
                          {c.mandatory ? 'Required' : 'Optional'} · {c.language}
                        </p>
                      </div>
                      <h2>{c.title}</h2>
                      {manage && (
                        <p>
                          <UsersRound /> {audienceSummary(c.audience)}
                          {c.audience?.automatic ? ' · Auto-assign on' : ''}
                        </p>
                      )}
                      {manage && <Versions course={course} data={data} send={send} edit={edit} />}
                      <p>
                        {c.lessons.length} lessons · {c.minutes} min · {c.quiz.length} questions{' '}
                        {c.session ? '· In person' : ''}
                      </p>
                      <details>
                        <summary>Review content</summary>
                        <div className="stack reading">
                          <p>{c.description}</p>
                          {c.lessons.map((l) => (
                            <div key={l.id}>
                              <strong>
                                {l.module} / {l.title} · {l.kind}
                              </strong>
                              <p>{l.text}</p>
                              {(l.file || l.url) && (
                                <a href={mediaUrl(course, l, true)} target="_blank" rel="noreferrer">
                                  Open resource
                                </a>
                              )}
                            </div>
                          ))}
                          {c.quiz.map((q, i) => (
                            <div key={i}>
                              {q.question}
                              {q.type === 'written' ? (
                                <p>Manual grading</p>
                              ) : (
                                <p>{q.options.map((o, j) => (j === q.answer ? '✓ ' + o : o)).join(' · ')}</p>
                              )}
                            </div>
                          ))}
                          {sessions(c).map((slot, i) => (
                            <p key={i}>
                              {slot.cancelled ? 'Cancelled · ' : ''}
                              {slot.venue} · {slot.start} EAT
                            </p>
                          ))}
                        </div>
                      </details>
                      <div className="actions">
                        {course.status === 'draft' && (
                          <button onClick={() => edit(course)}>Edit draft</button>
                        )}
                        {manage && course.status === 'draft' && (
                          <button
                            className="gold"
                            onClick={() => {
                              if (
                                confirm(
                                  hasAudience(c.audience)
                                    ? 'Publish and assign to ' +
                                        recipients(c.audience, course.cohort_id, data.people).length +
                                        ' current matches in this event? ' +
                                        audienceSummary(c.audience) +
                                        (c.audience?.automatic
                                          ? '. Future matches will be assigned automatically.'
                                          : '') +
                                        (c.prerequisites?.length ? ' Includes prerequisite courses.' : '')
                                    : 'Publish this version? Content will be locked. You can then assign participants.',
                                )
                              )
                                void action('publish');
                            }}
                          >
                            Publish
                          </button>
                        )}
                        {manage && course.status !== 'draft' && (
                          <button className="gold" onClick={() => navigate('Team training', course.id)}>
                            <UsersRound />
                            {course.status === 'published' ? 'Assign and track' : 'Report'}
                          </button>
                        )}
                        {manage && (
                          <button
                            onClick={() =>
                              edit({
                                ...course,
                                id: '',
                                content: {
                                  ...c,
                                  edition: undefined,
                                  audience: undefined,
                                  releaseNotes: '',
                                  title: c.title + ' (copy)',
                                },
                              })
                            }
                          >
                            Duplicate
                          </button>
                        )}
                        {manage && course.status !== 'archived' && (
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  'Archive this course? Progress will be frozen and deployment requirements removed.',
                                )
                              )
                                void action('archive');
                            }}
                          >
                            Archive
                          </button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </>
        ) : active === 'Team training' ? (
          <>
            {!practice && desk && monitor && <FollowUp endpoint={endpoint} />}
            {!report ? (
              <p data-slot="card" className="panel">
                No published courses available for your teams.
              </p>
            ) : (
              <>
                <label>
                  Course
                  <select value={report.id} onChange={(e) => select(e.target.value)}>
                    {options.map((c) => (
                      <option key={c.id} value={c.id}>
                        {events.find((e) => e.id === c.cohort_id)?.code} {c.content.title} · v{editionOf(c)} ·{' '}
                        {c.status}
                      </option>
                    ))}
                  </select>
                </label>
                <Report key={report.id} course={report} data={data} send={send} />
              </>
            )}
          </>
        ) : active === 'Deployment' ? (
          <>
            <p>
              Only incomplete, mandatory assignments on published courses affect roster assignments. Existing
              placements stay unchanged.
            </p>
            {events.map((e) => (
              <div key={e.id} className="stack">
                <label className="panel row">
                  {e.code}
                  <select
                    aria-label={e.code + ' deployment policy'}
                    value={e.block_untrained ? 'block' : 'warn'}
                    onChange={(ev) => {
                      if (confirm('Change deployment checks for ' + e.code + '?'))
                        void send({ action: 'policy', event: e.id, block: ev.target.value === 'block' });
                    }}
                  >
                    <option value="warn">Warn on incomplete training</option>
                    <option value="block">Block until complete</option>
                  </select>
                </label>
                <Readiness event={e.id} data={data} />
              </div>
            ))}
          </>
        ) : selected && personal ? (
          <Learner
            key={personal.id}
            score={<Score course={selected} row={personal} board={data.boards?.[selected.id]} send={send} />}
            course={selected}
            row={personal}
            name={data.name}
            send={send}
            back={() => select('')}
          />
        ) : (
          <>
            <div className="stats">
              <div>
                <strong>{mine.length}</strong>Assigned
              </div>
              <div>
                <strong>{mine.filter((r) => r.completed_at).length}</strong>Completed
              </div>
              <div>
                <strong>
                  {
                    mine.filter(
                      (r) =>
                        !r.completed_at &&
                        courses.some(
                          (c) =>
                            c.id === r.course_id &&
                            c.status === 'published' &&
                            c.content.deadline &&
                            c.content.deadline < today,
                        ),
                    ).length
                  }
                </strong>
                Overdue
              </div>
            </div>
            {!!mine.length && <Milestones courses={courses} rows={mine} />}
            {!mine.length && (
              <section data-slot="card" className="panel empty">
                <GraduationCap />
                <h2>No courses assigned yet</h2>
                <p>Your lessons and in-person sessions will appear here.</p>
              </section>
            )}
            {mine.map((r) => {
              const item = courses.find((v) => v.id === r.course_id);
              if (!item) return null;
              const c = item.content,
                n = percent(c, r.progress);
              const slot = booked(c, r.progress);
              const unlocked = prerequisitesMet(c, mine, me);
              return (
                <section key={r.id} className="panel stack">
                  <div className="row">
                    <small>
                      {item.status === 'archived' ? 'Archived' : c.mandatory ? 'Required' : 'Optional'} ·{' '}
                      {c.minutes} min
                    </small>
                    <strong>{n}%</strong>
                  </div>
                  <h2>
                    {c.title} · v{editionOf(item)}
                  </h2>
                  <p>{c.description}</p>
                  <progress max={100} value={n} />
                  {!r.completed_at && item.status === 'published' && (
                    <>
                      {r.reminded_at && <small>Training reminder · Please finish this course</small>}
                      {c.deadline && (
                        <p>
                          {c.deadline < today ? 'Overdue' : 'Due'} · {c.deadline}
                        </p>
                      )}
                    </>
                  )}
                  {c.session && (
                    <p>
                      {needsBooking(c) && r.progress.batch === undefined
                        ? 'Choose a physical session'
                        : slot.cancelled
                          ? 'Physical session cancelled'
                          : 'In person · ' + slot.venue + ' · ' + slot.start.replace('T', ' ') + ' EAT'}
                    </p>
                  )}
                  {!unlocked && (
                    <p>
                      Complete first ·{' '}
                      {c.prerequisites
                        ?.filter((id) => !mine.some((t) => t.course_id === id && t.completed_at))
                        .map((id) => courses.find((t) => t.id === id)?.content.title)
                        .join(', ')}
                    </p>
                  )}
                  <button disabled={!unlocked} className="gold" onClick={() => select(item.id)}>
                    {!unlocked
                      ? 'Locked'
                      : r.progress.revoked
                        ? 'Review course'
                        : r.certificate
                          ? 'Review and view certificate'
                          : item.status === 'archived'
                            ? 'Review'
                            : n
                              ? 'Continue'
                              : 'Start course'}
                  </button>
                </section>
              );
            })}
          </>
        )}
      </fieldset>
    </div>
  );
}
