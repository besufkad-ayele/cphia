import { useState } from 'react';
import { editionOf, rewards, historyOf } from '@/app/lib/courses/model';
import { Scan } from './scan';
import { Insights, sessionName, Grade, videoReport } from './insights';
import {
  online,
  booked,
  needsBooking,
  sessions,
  percent,
  type Course,
  type Workspace,
} from '@/app/lib/courses/model';
import type { Send } from './courses';

export function Report({ data, course, send }: { data: Workspace; course: Course; send: Send }) {
  const c = course.content;
  const people = data.people.filter((p) => p.cohort_id === course.cohort_id);
  const rows = new Map(data.rows.filter((r) => r.course_id === course.id).map((r) => [r.learner, r]));
  const [role, setRole] = useState(''),
    [sector, setSector] = useState(''),
    [team, setTeam] = useState(''),
    [search, setSearch] = useState('');
  const [selected, pick] = useState<string[]>([]);
  const [page, go] = useState(0);
  const visible = people.filter(
    (p) =>
      (!role || p.role === role) &&
      (!team || p.teams.includes(team)) &&
      (!sector || sector === p.sector) &&
      (p.name + ' ' + p.code).toLowerCase().includes(search.trim().toLowerCase()) &&
      (data.manage || data.assign || rows.has(p.learner)),
  );
  const available = visible.filter((p) => !rows.has(p.learner)).map((p) => p.learner);
  const previous = new Set(
    historyOf(course, data.courses)
      .filter((t) => editionOf(t) < editionOf(course))
      .map((t) => t.id),
  );
  const earlierLearners = new Set(data.rows.filter((r) => previous.has(r.course_id)).map((r) => r.learner));
  const returning = available.filter((id) => earlierLearners.has(id));
  const assigned = visible.filter((p) => rows.has(p.learner));
  const finished = assigned.filter((p) => rows.get(p.learner)?.completed_at);
  const active = course.status === 'published';
  async function exportReport() {
    const { Workbook } = await import('exceljs');
    const book = new Workbook(),
      sheet = book.addWorksheet('Training');
    sheet.addRow([
      'Event',
      'Course',
      'Version',
      'XP',
      'Badges',
      'Name',
      'ID',
      'Role',
      'Sector',
      'Teams',
      'Assigned',
      'Progress (%)',
      'Latest quiz (%)',
      'Attempts',
      'Attendance',
      'Completed',
      'Certificate',
      'Status',
      'Session',
      'Arrival',
      'Departure',
      'Late',
      'Left early',
      'Video progress',
      ...c.lessons.map((l) => l.kind + ' · ' + l.title),
    ]);
    for (const person of assigned) {
      const r = rows.get(person.learner)!;
      sheet.addRow([
        data.events.find((e) => e.id === course.cohort_id)?.code || '',
        c.title,
        editionOf(course),
        rewards(c, r).points,
        rewards(c, r).badges.join(', '),
        person.name,
        person.code,
        person.role,
        person.sector,
        data.teams
          .filter((t) => person.teams.includes(t.id))
          .map((t) => t.name)
          .join(', '),
        r.assigned_at,
        percent(c, r.progress),
        r.progress.attempts.at(-1)?.pending ? 'Pending' : r.progress.attempts.at(-1)?.score,
        r.progress.attempts.length,
        r.progress.attendance?.at,
        r.completed_at,
        r.certificate,
        r.progress.revoked ? 'Revoked' : r.certificate ? 'Valid' : '',
        sessionName(c, r),
        r.progress.arrival?.at,
        r.progress.departure,
        r.progress.attendance?.late,
        r.progress.departure
          ? Date.parse(r.progress.departure) < Date.parse(booked(c, r.progress).end + '+03:00')
          : undefined,
        videoReport(c, r),
        ...c.lessons.map((l) => r.progress.done[l.id]),
      ]);
    }
    sheet.columns.forEach((col) => {
      col.width = 26;
    });
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
    a.download = 'training-' + course.id + '.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  return (
    <section data-slot="card" className="panel stack">
      <div className="row">
        <h2>
          {c.title} · v{editionOf(course)}
        </h2>
        <button disabled={!assigned.length} onClick={exportReport}>
          Export Excel
        </button>
      </div>
      {active && c.session && data.mark && (
        <Scan rows={assigned.map((p) => ({ name: p.name, row: rows.get(p.learner)! }))} send={send} />
      )}
      <Insights
        c={c}
        manage={data.manage}
        list={assigned.map((p) => ({ name: p.name, row: rows.get(p.learner)! }))}
      />
      {sessions(c).map((s, i) => (
        <div key={i} className="divider">
          <p>
            {s.cancelled ? 'Cancelled · ' : ''}
            {s.makeup ? 'Makeup · ' : ''}
            {s.venue} · {s.start.replace('T', ' ')} EAT ·{' '}
            {Array.from(rows.values()).filter((r) => !needsBooking(c) || r.progress.batch === i).length}{' '}
            {s.capacity ? 'of ' + s.capacity + ' seats' : 'participants'}
          </p>
          {active && data.manage && Date.parse(s.start + '+03:00') > Date.now() && (
            <details key={course.revision + String(s.updated)}>
              <summary>Reschedule or cancel</summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  if (confirm('Update this session for assigned participants?'))
                    void send({
                      action: 'schedule',
                      id: course.id,
                      revision: course.revision,
                      batch: i,
                      schedule: {
                        venue: f.get('venue'),
                        start: f.get('start'),
                        end: f.get('end'),
                        cancelled: f.has('cancelled'),
                      },
                    });
                }}
              >
                <label>
                  Venue
                  <input required name="venue" defaultValue={s.venue} />
                </label>
                <div className="pair">
                  <label>
                    Start (EAT)
                    <input name="start" type="datetime-local" required defaultValue={s.start} />
                  </label>
                  <label>
                    End (EAT)
                    <input name="end" type="datetime-local" required defaultValue={s.end} />
                  </label>
                </div>
                <label className="check">
                  <input name="cancelled" type="checkbox" defaultChecked={s.cancelled} />
                  Cancel session
                </label>
                <button>Save schedule</button>
              </form>
            </details>
          )}
        </div>
      ))}
      <div
        className="pair"
        onChange={() => {
          go(0);
          pick([]);
        }}
      >
        <input
          type="search"
          aria-label="Find person"
          placeholder="Name or registration ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option>
          {[...new Set(people.map((p) => p.role))].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <select aria-label="Team" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">All spaces</option>
          {data.teams
            .filter((t) => t.cohort_id === course.cohort_id)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
        <select aria-label="Sector" value={sector} onChange={(e) => setSector(e.target.value)}>
          <option value="">All sectors</option>
          {[...new Set(people.map((p) => p.sector).filter(Boolean))].sort().map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <p>
        {assigned.length} assigned · {finished.length} completed · {assigned.length - finished.length}{' '}
        outstanding
      </p>
      {(data.manage || data.assign) && active && (
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              disabled={!available.length}
              checked={!!available.length && selected.length === available.length}
              onChange={(e) => pick(e.target.checked ? available : [])}
            />
            Select all {available.length} unassigned matches
          </label>
          {!!previous.size && (
            <button disabled={!returning.length} onClick={() => pick(returning)}>
              Select {returning.length} from earlier versions
            </button>
          )}
          <button
            className="gold"
            disabled={!selected.length}
            onClick={async () => {
              if (
                confirm(
                  'Assign this course to ' +
                    selected.length +
                    ' participants?' +
                    (c.prerequisites?.length ? ' Required courses will also be assigned.' : ''),
                ) &&
                (await send({
                  action: 'assign',
                  id: course.id,
                  revision: course.revision,
                  learners: selected,
                }))
              )
                pick([]);
            }}
          >
            Assign {selected.length}
          </button>
        </div>
      )}
      {!visible.length && <p>No matching participants.</p>}
      {visible.slice(page * 20, page * 20 + 20).map((person) => {
        const r = rows.get(person.learner);
        return (
          <div className="row divider" key={person.learner}>
            <div>
              <label className="check">
                {!r && active && (data.manage || data.assign) && (
                  <input
                    type="checkbox"
                    checked={selected.includes(person.learner)}
                    onChange={(e) =>
                      pick(
                        e.target.checked
                          ? [...selected, person.learner]
                          : selected.filter((k) => k !== person.learner),
                      )
                    }
                  />
                )}
                {person.name}
              </label>
              <p>{[person.code, person.role, person.sector].filter(Boolean).join(' · ')}</p>
            </div>
            {r && (
              <div>
                <strong className={r.completed_at ? 'mint' : ''}>
                  {r.completed_at ? 'Complete' : percent(c, r.progress) + '%'}
                </strong>
                <p>
                  {r.progress.attempts.at(-1)?.pending
                    ? 'Grading pending'
                    : r.progress.attendance
                      ? 'Attended'
                      : online(c, r.progress)
                        ? 'Online complete'
                        : r.progress.attempts.length
                          ? 'Quiz ' + r.progress.attempts.at(-1)?.score + '%'
                          : 'Online pending'}
                </p>
              </div>
            )}
            {r && (
              <div>
                <p>
                  {rewards(c, r).points} XP · {rewards(c, r).badges.join(' · ')}
                </p>
                <p>{sessionName(c, r)}</p>
                <p>{videoReport(c, r)}</p>
                {r.progress.arrival && (
                  <p>
                    Checked in · {r.progress.arrival.method} ·{' '}
                    {new Date(r.progress.arrival.at).toLocaleString('en-GB', {
                      timeZone: 'Africa/Addis_Ababa',
                    })}{' '}
                    EAT {r.progress.attendance?.late ? '· Late' : ''}
                  </p>
                )}
                {r.progress.departure && (
                  <p>
                    {Date.parse(r.progress.departure) < Date.parse(booked(c, r.progress).end + '+03:00')
                      ? 'Left early'
                      : 'Checked out'}
                  </p>
                )}
                {r.progress.revoked && <p>Certificate revoked</p>}
                {active &&
                  data.manage &&
                  r.learner !== data.me &&
                  r.certificate &&
                  (r.progress.revoked ? (
                    <button
                      onClick={() => {
                        if (confirm('Issue a new certificate number?'))
                          void send({ id: r.id, action: 'reissue' });
                      }}
                    >
                      Reissue certificate
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        const reason = prompt('Reason for revoking this certificate');
                        if (reason?.trim()) void send({ action: 'revoke', id: r.id, reason });
                      }}
                    >
                      Revoke certificate
                    </button>
                  ))}
              </div>
            )}
            {r && active && !r.completed_at && data.me !== r.learner && (
              <div className="actions">
                {data.manage && <Grade c={c} r={r} send={send} />}
                {data.monitor && (
                  <button onClick={() => send({ action: 'remind', id: r.id })}>
                    {r.reminded_at ? 'Remind again' : 'Remind in portal'}
                  </button>
                )}
                {c.session && !booked(c, r.progress).cancelled && data.mark && !r.progress.attendance && (
                  <>
                    <button
                      disabled={
                        (needsBooking(c) && r.progress.batch === undefined) ||
                        (booked(c, r.progress).requireOnline && !online(c, r.progress))
                      }
                      onClick={() => send({ id: r.id, action: r.progress.arrival ? 'depart' : 'arrive' })}
                    >
                      {r.progress.arrival ? 'Check out & verify' : 'Check in'}
                    </button>
                    {!r.progress.arrival && (
                      <button
                        disabled={
                          (needsBooking(c) && r.progress.batch === undefined) ||
                          (booked(c, r.progress).requireOnline && !online(c, r.progress))
                        }
                        onClick={() => {
                          if (confirm('Verify in-person attendance for ' + person.name + '?'))
                            void send({ action: 'attend', id: r.id });
                        }}
                      >
                        Mark attended
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
      {visible.length > 20 && (
        <div className="row">
          <button disabled={!page} onClick={() => go(page - 1)}>
            Previous
          </button>
          Page {page + 1} of {Math.ceil(visible.length / 20)}
          <button disabled={(page + 1) * 20 >= visible.length} onClick={() => go(page + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
  );
}
