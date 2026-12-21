import { useCallback, useEffect, useState } from 'react';
import type { FollowUp as Groups } from '@/app/lib/courses/model';

/** Overdue mandatory training for the people this lead looks after, with one-tap nudges. */
export function FollowUp({ endpoint }: { endpoint: string }) {
  const [data, set] = useState<Groups>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch(endpoint + '?followup=1', { cache: 'no-store' });
    if (res.ok) set((await res.json()).followUp);
  }, [endpoint]);
  useEffect(() => {
    void load();
  }, [load]);
  async function nudge(course: string, learners: string[]) {
    if (!window.confirm('Send a training reminder to ' + learners.length + (learners.length === 1 ? ' person?' : ' people?'))) return;
    setBusy(true);
    setNote('');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'nudge', id: course, learners }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.message || 'Reminders could not be sent.');
      setNote(
        'Reminded ' +
          result.nudged +
          (result.skipped ? ' · ' + result.skipped + ' already reminded in the last 12 hours' : '') +
          '.',
      );
      await load();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!data?.length) return null;
  const total = data.reduce((n, c) => n + c.total, 0);
  return (
    <details data-slot="card" className="panel" open>
      <summary>
        Overdue training · {total} {total === 1 ? 'person' : 'people'}
      </summary>
      {note && <p role="status">{note}</p>}
      {data.map((c) => (
        <section key={c.course.id} className="stack divider">
          <div className="row">
            <strong>
              {c.course.title} · due {c.course.deadline} · {c.total} overdue
            </strong>
            <button
              className="gold"
              disabled={busy}
              onClick={() => void nudge(c.course.id, c.groups.flatMap((g) => g.people.map((p) => p.learner)))}
            >
              Remind all {c.total}
            </button>
          </div>
          {c.groups.map((g) => (
            <details key={g.team + '|' + g.captain}>
              <summary className="row">
                <span>
                  {g.teamName} · {g.captain === 'Leads' ? 'Captains and supervisors' : g.captain ? 'Captain ' + g.captain : 'No captain'}{' '}
                  · <strong>{g.people.length}</strong>
                </span>
                <button
                  disabled={busy}
                  onClick={(e) => {
                    e.preventDefault();
                    void nudge(c.course.id, g.people.map((p) => p.learner));
                  }}
                >
                  Remind {g.people.length}
                </button>
              </summary>
              <ul>
                {g.people.map((p) => (
                  <li key={p.learner}>
                    {p.name}
                    {p.reminded && (
                      <small>
                        {' '}
                        · reminded{' '}
                        {new Date(p.reminded).toLocaleString('en-GB', {
                          timeZone: 'Africa/Addis_Ababa',
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}{' '}
                        EAT
                      </small>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      ))}
    </details>
  );
}
