import { Award, History, Trophy } from 'lucide-react';
import {
  achievements,
  editionOf,
  historyOf,
  rewards,
  type Course,
  type Enrollment,
  type Workspace,
} from '@/app/lib/courses/model';
import type { Send } from './courses';

export function Versions({
  course,
  data,
  edit,
  send,
}: {
  course: Course;
  data: Workspace;
  edit: (c: Course) => void;
  send: Send;
}) {
  const items = historyOf(course, data.courses);
  const draft = items.find((c) => c.status === 'draft');
  const latest = items.find((c) => c.status === 'published');
  const create = (src: Course) => send({ action: 'version', id: src.id, revision: src.revision });
  return (
    <div className="stack divider">
      <div className="row">
        <strong>
          Version {editionOf(course)} {course.content.edition && '· based on v' + course.content.edition.from}
        </strong>
        {course.status !== 'draft' &&
          (draft ? (
            <button onClick={() => edit(draft)}>Edit v{editionOf(draft)} draft</button>
          ) : (
            <button onClick={() => create(course)}>
              {course.id === latest?.id ? 'Create new version' : 'Restore as new draft'}
            </button>
          ))}
      </div>
      {course.content.releaseNotes && <p>{course.content.releaseNotes}</p>}
      <details>
        <summary>
          <History size={16} /> Version history ({items.length})
        </summary>
        <p>
          Restoring creates a separate draft. Earlier enrollments, grades and certificates stay with their
          version.
        </p>
        {items.map((t) => (
          <div key={t.id} className="row divider">
            <div>
              <strong>
                v{editionOf(t)} · {t.content.title} · {t.status}
              </strong>
              <p>{t.content.releaseNotes || (!t.content.edition ? 'Original course' : 'Changes pending')}</p>
              <small>
                {t.content.lessons.length} lessons · {t.content.quiz.length} questions ·{' '}
                {data.rows.filter((r) => r.course_id === t.id).length} assigned
              </small>
            </div>
            {t.status !== 'draft' && !draft && t.id !== course.id && (
              <button onClick={() => create(t)}>Restore v{editionOf(t)} as draft</button>
            )}
          </div>
        ))}
      </details>
    </div>
  );
}
export function Milestones({ courses, rows }: { courses: Course[]; rows: Enrollment[] }) {
  const stats = achievements(courses, rows);
  return (
    <section data-slot="card" className="panel stack milestones">
      <div className="row">
        <h2>
          <Trophy /> My achievements
        </h2>
        <strong>
          Level {stats.level} · {stats.points} XP
        </strong>
      </div>
      <progress aria-label="Next level" max={100} value={100 - stats.remaining} />
      <p>
        {stats.remaining} XP to level {stats.level + 1} · {stats.badges.length} badges earned
      </p>
      <div className="actions">
        {stats.badges.map((b) => (
          <span className="earned" key={b}>
            <Award size={16} />
            {b}
          </span>
        ))}
        {!stats.badges.length && <p>Finish your first lesson to earn the First step badge.</p>}
      </div>
      <details>
        <summary>How to earn XP</summary>
        <p>
          Earn 10 XP per lesson, 25 for passing a quiz, 25 for verified attendance and 50 for completing a
          course. Your highest total across versions counts once. Earn milestone badges at 3, 5, 10 and 25
          completed courses. Points do not affect eligibility or paid hours.
        </p>
      </details>
    </section>
  );
}
export function Score({
  course,
  row,
  board,
  send,
}: {
  course: Course;
  row: Enrollment;
  board?: { rank: number; self: boolean; points: number }[];
  send: Send;
}) {
  const stats = rewards(course.content, row);
  return (
    <section data-slot="card" className="panel stack">
      <div className="row">
        <strong>
          Version {editionOf(course)} · {stats.points} XP
        </strong>
        <div className="actions">
          {stats.badges.map((b) => (
            <span className="earned" key={b}>
              <Award size={16} />
              {b}
            </span>
          ))}
        </div>
      </div>
      {course.content.releaseNotes && <p>What changed · {course.content.releaseNotes}</p>}
      {course.status === 'published' && course.content.leaderboard && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={!!row.progress.ranked}
              onChange={(e) => send({ action: 'rank', id: row.id, ranked: e.target.checked })}
            />
            Join this version’s anonymous leaderboard
          </label>
          <p>Participants see ranks and XP only. Leave at any time.</p>
          {!!board?.length && (
            <div>
              <h3>Course leaderboard</h3>
              {board.map((s, i) => (
                <div className={'row divider ' + (s.self ? 'mint' : '')} key={i}>
                  <strong>
                    #{s.rank} · {s.self ? 'You' : 'Participant'}
                  </strong>
                  <span>{s.points} XP</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
