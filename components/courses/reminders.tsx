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
  const alerts = data.rows.flatMap((r) => {
    const course = catalog.get(r.course_id);
    if (!course) return [];
    const own = r.learner === data.me;
    if (!own && !data.monitor) return [];
    return trainingNotices(
      course,
      r,
      now,
      own ? 'Learner' : data.manage ? 'Admin' : data.captain ? 'Zone captain' : 'Supervisor',
    ).map((a) => ({ ...a, text: own ? a.text : roster.get(course.cohort_id + r.learner) + ' · ' + a.text }));
  });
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
