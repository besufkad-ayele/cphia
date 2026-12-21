import { useState, useEffect } from 'react';
import { trainingNotices, type Workspace } from '@/app/lib/courses/model';
import type { Send } from './courses';
export function Reminders({ data, send }: { data: Workspace; send: Send }) {
  const [now, tick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const catalog = new Map(data.courses.map((c) => [c.id, c]));
  const roster = new Map(data.people.map((p) => [p.cohort_id + p.learner, p.name]));
  // A lead's own reminders are listed one by one. Their team's are counted per course,
  // so an event desk sees "Safety briefing · 37 overdue" instead of 37 separate lines.
  const team = new Map<string, { key: string; text: string; names: string[] }>();
  const alerts = data.rows.flatMap((r) => {
    const course = catalog.get(r.course_id);
    if (!course) return [];
    const own = r.learner === data.me;
    if (!own && !data.monitor) return [];
    const notices = trainingNotices(
      course,
      r,
      now,
      own ? 'Learner' : data.manage ? 'Admin' : data.captain ? 'Zone captain' : 'Supervisor',
    );
    if (own) return notices;
    for (const n of notices) {
      const kind = n.key.endsWith('-grading') ? 'grading' : 'escalation';
      const key = course.id + ':' + kind;
      const entry = team.get(key) ?? { key, text: course.content.title + ' · ', names: [] };
      entry.names.push(roster.get(course.cohort_id + r.learner) || 'Unnamed');
      entry.text =
        course.content.title +
        ' · ' +
        entry.names.length +
        (kind === 'grading' ? ' with written answers to grade' : ' overdue');
      team.set(key, entry);
    }
    return [];
  });
  alerts.push(...[...team.values()].map(({ key, text }) => ({ key, text })));
  if (!alerts.length && !data.delivery) return null;
  return (
    <details data-slot="card" className="panel">
      <summary>Training reminders · {alerts.length}</summary>
      {data.delivery && (
        <div className="actions">
          {(['email', 'push'] as const).map((k) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={!!data.delivery?.[k]}
                onChange={(e) => send({ action: 'delivery', ...data.delivery, [k]: e.target.checked })}
              />
              {k === 'email' ? 'Email to my account' : 'Push to my registered tracking device'}
            </label>
          ))}
        </div>
      )}
      {alerts.map((a) => (
        <p className="divider" key={a.key}>
          {a.text}
        </p>
      ))}
    </details>
  );
}
