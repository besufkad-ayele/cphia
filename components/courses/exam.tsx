import { useEffect, useState } from 'react';
import { examWait, online, type Curriculum, type Enrollment } from '@/app/lib/courses/model';
import type { Send } from './courses';

export function Exam({
  c,
  row,
  send,
  locked,
}: {
  c: Curriculum;
  row: Enrollment;
  send: Send;
  locked: boolean;
}) {
  const p = row.progress,
    exam = p.exam,
    last = p.attempts.at(-1);
  const [now, tick] = useState(() => Date.now());
  const [answers, set] = useState<Record<number, string | number>>({});
  useEffect(() => {
    if (!c.minutesLimit && !c.retryMinutes) return;
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [c.minutesLimit, c.retryMinutes]);
  const wait = examWait(c, p, now);
  const left =
    exam && c.minutesLimit ? Math.ceil((Date.parse(exam.start) + 60000 * c.minutesLimit - now) / 1000) : null;
  const expired = left !== null && left <= 0;
  return (
    <section data-slot="card" className="panel stack">
      <h2>Assessment · Pass at {c.pass}%</h2>
      <p>
        {c.draw || c.quiz.length} questions · {c.minutesLimit ? c.minutesLimit + ' min' : 'Untimed'} ·{' '}
        {p.attempts.length} of {c.maxAttempts || 'unlimited'} attempts used
      </p>
      {last && (
        <strong>
          {last.pending
            ? 'Awaiting instructor grading'
            : last.expired
              ? 'Time expired · 0%'
              : 'Latest score ' + last.score + '%'}
        </strong>
      )}
      {last &&
        !last.pending &&
        !last.expired &&
        last.questions?.map(
          (n, i) =>
            c.quiz[n]?.explanation && (
              <details key={n}>
                <summary>
                  {last.correct?.[i] ? 'Correct' : 'Incorrect'} · {c.quiz[n].question}
                </summary>
                <p>{c.quiz[n].explanation}</p>
              </details>
            ),
        )}
      {online(c, p) ? (
        <strong className="mint">Passed</strong>
      ) : locked ? null : !c.lessons.every((l) => p.done[l.id]) ? (
        <p>Complete every lesson to unlock the assessment.</p>
      ) : wait ? (
        <p>{wait}</p>
      ) : !exam ? (
        <button className="gold" onClick={() => send({ action: 'begin', id: row.id })}>
          {last ? 'Retry quiz' : 'Start quiz'}
        </button>
      ) : (
        <>
          {left !== null && (
            <strong role="timer">
              {expired
                ? 'Time expired. Record this attempt to continue.'
                : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' remaining'}
            </strong>
          )}
          {!expired &&
            exam.questions.map((n, i) => {
              const q = c.quiz[n];
              return (
                <fieldset key={n}>
                  <legend>
                    {i + 1}. {q.question}
                  </legend>
                  {q.type === 'written' ? (
                    <textarea
                      aria-label={q.question}
                      maxLength={2000}
                      value={answers[i] ?? ''}
                      onChange={(e) => set({ ...answers, [i]: e.target.value })}
                    />
                  ) : (
                    exam.choices[i].map((j) => (
                      <label key={j} className="check">
                        <input
                          type="radio"
                          name={'q' + i}
                          checked={answers[i] === j}
                          onChange={() => set({ ...answers, [i]: j })}
                        />
                        {q.options[j]}
                      </label>
                    ))
                  )}
                </fieldset>
              );
            })}
          <button
            className="gold"
            disabled={!expired && exam.questions.some((_, i) => !String(answers[i] ?? '').trim())}
            onClick={() =>
              send({
                id: row.id,
                action: 'quiz',
                answers: expired ? [] : exam.questions.map((_, i) => answers[i]),
              })
            }
          >
            {expired ? 'Record timeout' : 'Submit answers'}
          </button>
        </>
      )}
    </section>
  );
}
