import { useState } from 'react';
import {
  booked,
  needsBooking,
  watchedPercent,
  type Curriculum,
  type Enrollment,
  type Workspace,
} from '@/app/lib/courses/model';
import type { Send } from './courses';
import { Certificate } from './certificate';

export function Grade({ c, r, send }: { c: Curriculum; r: Enrollment; send: Send }) {
  const [marks, set] = useState<Record<number, number>>({});
  const last = r.progress.attempts.at(-1);
  if (!last?.pending) return null;
  const written =
    last.questions?.map((q, i) => ({ q, i })).filter(({ q }) => c.quiz[q].type === 'written') ?? [];
  return (
    <details data-slot="card" className="panel">
      <summary>Grade written answers</summary>
      {written.map(({ q, i }) => (
        <fieldset key={q}>
          <legend>{c.quiz[q].question}</legend>
          <p>{last.responses?.[i]}</p>
          {[1, 0].map((n) => (
            <button key={n} aria-pressed={marks[i] === n} onClick={() => set({ ...marks, [i]: n })}>
              {n ? 'Correct' : 'Incorrect'}
            </button>
          ))}
        </fieldset>
      ))}
      <button
        className="gold"
        disabled={written.some(({ i }) => marks[i] === undefined)}
        onClick={() => send({ action: 'grade', id: r.id, answers: written.map(({ i }) => marks[i]) })}
      >
        Save grade
      </button>
    </details>
  );
}
export function sessionName(c: Curriculum, r: Enrollment) {
  const slot = booked(c, r.progress);
  if (!slot) return '';
  if (needsBooking(c) && r.progress.batch === undefined) return 'Booking required';
  return slot.venue + ' · ' + slot.start.replace('T', ' ') + ' EAT';
}
export function videoReport(c: Curriculum, r: Enrollment) {
  return c.lessons
    .filter((l) => l.kind === 'Video')
    .map((l) => {
      const stats = r.progress.viewing?.[l.id],
        coverage = watchedPercent(r.progress.watched?.[l.id] ?? []);
      return (
        l.title +
        ' · ' +
        coverage +
        '% watched' +
        (stats
          ? ' · ' +
            Math.round(stats.played) +
            's of ' +
            Math.round(stats.duration) +
            's played · ' +
            (stats.skips ?? 0) +
            ' forward seeks · ~' +
            Math.round(Math.max(0, stats.played - (stats.duration * coverage) / 100)) +
            's replayed'
          : '')
      );
    })
    .join(' / ');
}
export function Insights({
  c,
  list,
  manage,
}: {
  c: Curriculum;
  list: { name: string; row: Enrollment }[];
  manage: boolean;
}) {
  const [print, set] = useState('');
  const attempts = list.flatMap(({ row }) => row.progress.attempts.filter((t) => !t.pending));
  const missed = c.quiz
    .map((q, i) => ({
      q: q.question,
      n: attempts.filter((a) => !a.expired && a.questions?.some((id, j) => id === i && !a.correct?.[j]))
        .length,
    }))
    .sort((a, b) => b.n - a.n);
  const due = Date.parse(c.deadline + 'T23:59:59+03:00');
  const certs = list.filter(({ row }) => row.certificate && !row.progress.revoked);
  function exportPDF(kind: string) {
    set(kind);
    window.addEventListener('afterprint', () => set(''), { once: true });
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  }
  if (!list.length) return null;
  return (
    <>
      <div className="stats">
        <div>
          <strong>{Math.round((100 * list.filter((x) => x.row.completed_at).length) / list.length)}%</strong>
          Completed
        </div>
        <div>
          <strong>
            {attempts.length
              ? Math.round(attempts.reduce((a, t) => a + t.score, 0) / attempts.length) + '%'
              : '—'}
          </strong>
          Mean quiz score
        </div>
        <div>
          <strong>{list.filter((x) => !x.row.completed_at && due < Date.now()).length}</strong>Overdue
        </div>
      </div>
      {manage && !!missed[0]?.n && (
        <p>
          Most missed · {missed[0].q} ({missed[0].n} incorrect)
        </p>
      )}
      <div className="actions">
        <button onClick={() => exportPDF('results')}>Print report / PDF</button>
        {manage && !!certs.length && (
          <button onClick={() => exportPDF('awards')}>Print certificates ({certs.length})</button>
        )}
      </div>
      {print && (
        <div className="training-print">
          {print === 'awards' ? (
            certs.map(({ name, row }) => <Certificate key={row.id} c={c} name={name} row={row} />)
          ) : (
            <>
              <h2>{c.title} · Training report</h2>
              {list.map(({ name, row }) => (
                <div key={row.id}>
                  <strong>
                    {name} · {row.completed_at ? 'Complete' : 'Pending'}
                  </strong>
                  <p>
                    {sessionName(c, row)} {videoReport(c, row)}
                  </p>
                  <p>
                    Quiz attempts {row.progress.attempts.length} ·{' '}
                    {row.progress.attendance ? 'Attended' : ' '}
                  </p>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </>
  );
}
export function Readiness({ data, event }: { data: Workspace; event: string }) {
  const required = new Map(
    data.courses
      .filter((t) => t.cohort_id === event && t.status === 'published' && t.content.mandatory)
      .map((t) => [t.id, t.content.title]),
  );
  const index = new Map<string, Enrollment[]>();
  for (const row of data.rows)
    if (required.has(row.course_id)) index.set(row.learner, [...(index.get(row.learner) ?? []), row]);
  return (
    <details data-slot="card" className="panel">
      <summary>Deployment readiness · {index.size} assigned</summary>
      {data.people
        .filter((p) => p.cohort_id === event)
        .map((p) => {
          const rows = index.get(p.learner);
          const pending = rows?.filter((r) => !r.completed_at).map((r) => required.get(r.course_id));
          return (
            <div key={p.learner} className="row divider">
              <span>
                {p.name} · {p.sector}
              </span>
              <strong>
                {!rows
                  ? 'No required assignments'
                  : pending?.length
                    ? 'Pending · ' + pending.join(', ')
                    : 'Ready'}
              </strong>
            </div>
          );
        })}
    </details>
  );
}
