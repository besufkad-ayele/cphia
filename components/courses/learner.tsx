import { Exam } from './exam';
import { booked, sessions, needsBooking, mergePlayback } from '@/app/lib/courses/model';
import { useState, useRef } from 'react';
import { Code, Certificate } from './certificate';
import { CheckCircle2, Circle, MapPin, Printer } from 'lucide-react';
import {
  watchedPercent,
  type Interval,
  mediaUrl,
  youtubeId,
  online,
  percent,
  type Course,
  type Enrollment,
} from '@/app/lib/courses/model';
import type { Send } from './courses';

export function Learner({
  score,
  course,
  row,
  name,
  send,
  back,
}: {
  score: React.ReactNode;
  course: Course;
  row: Enrollment;
  name: string;
  send: Send;
  back: () => void;
}) {
  const c = course.content,
    p = row.progress,
    s = booked(c, p);
  const [current, open] = useState(() => c.lessons.find((l) => !p.done[l.id])?.id ?? c.lessons[0]?.id);
  const timing = useRef({ last: 0, played: 0, skips: 0, saving: false });
  function metrics() {
    const video = player.current;
    if (!video || !Number.isFinite(video.duration) || !video.duration) return {};
    return { duration: video.duration, skips: timing.current.skips, played: timing.current.played };
  }
  const index = c.lessons.findIndex((l) => l.id === current),
    lesson = c.lessons[index];
  const src = lesson ? mediaUrl(course, lesson, row.learner.startsWith('a:')) : '';
  const submit = (action: string, values = {}) => send({ id: row.id, action, ...values });
  const player = useRef<HTMLVideoElement>(null);
  function playback(): Interval[] {
    const video = player.current;
    if (!video || !Number.isFinite(video.duration) || !video.duration) return [];
    const played = video.played;
    return Array.from({ length: played.length }, (_, i) => [
      played.start(i) / video.duration,
      Math.min(1, played.end(i) / video.duration),
    ]);
  }
  function savePlayback() {
    const video = player.current;
    const current = timing.current;
    if (video && !locked && !p.done[lesson.id] && Number.isFinite(video.duration) && !current.saving) {
      current.saving = true;
      const delta = current.played,
        skips = current.skips;
      void submit('position', {
        ...metrics(),
        lesson: lesson.id,
        position: video.ended ? 0 : Math.floor(video.currentTime),
        ranges: playback(),
      }).then((ok) => {
        if (ok) current.skips -= skips;
        if (ok) current.played = Math.max(0, current.played - delta);
        current.saving = false;
      });
    }
  }
  const locked = course.status === 'archived';
  return (
    <div className="stack">
      <div className="row">
        <button
          onClick={() => {
            savePlayback();
            back();
          }}
        >
          ← My courses
        </button>
        <strong>{percent(c, p)}% complete</strong>
      </div>
      {score}
      <section data-slot="card" className="panel stack">
        <h2>{c.title}</h2>
        <p>{c.description}</p>
        <p>
          {[c.instructor, c.language, c.minutes + ' min', c.deadline && 'Due ' + c.deadline]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <progress max={100} value={percent(c, p)} />
        {locked && <p>Archived · Read only</p>}
        {c.lessons.map((l, i) => (
          <div key={l.id}>
            {l.module !== c.lessons[i - 1]?.module && <h3>{l.module}</h3>}
            <button
              className="wide"
              aria-pressed={current === l.id}
              onClick={() => {
                savePlayback();
                open(l.id);
              }}
            >
              {p.done[l.id] ? <CheckCircle2 /> : <Circle />}
              {l.title}
              <small>{l.kind}</small>
            </button>
          </div>
        ))}
      </section>
      {lesson && (
        <section key={lesson.id} className="panel stack">
          <small>
            Lesson {index + 1} of {c.lessons.length} · {lesson.kind}
          </small>
          <h2>{lesson.title}</h2>
          {lesson.kind === 'Video' && !lesson.file && youtubeId(lesson.url) && (
            <iframe
              className="aspect-video w-full rounded-xl"
              src={`https://www.youtube-nocookie.com/embed/${youtubeId(lesson.url)}?rel=0`}
              title={lesson.title}
              allow="encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )}
          {lesson.kind === 'Video' && !(!lesson.file && youtubeId(lesson.url)) && (
            <>
              <video
                className="w-full rounded-xl"
                ref={player}
                controls
                preload="metadata"
                controlsList={lesson.download ? '' : 'nodownload'}
                src={src}
                onLoadedMetadata={(e) => {
                  const last = p.positions[lesson.id] || 0;
                  timing.current = { last, played: 0, skips: 0, saving: false };
                  e.currentTarget.currentTime = last;
                }}
                onSeeking={(e) => {
                  const v = e.currentTarget;
                  if (v.currentTime - timing.current.last > 1) timing.current.skips++;
                  if (lesson.preventSkip && !p.done[lesson.id]) {
                    const first = mergePlayback([...(p.watched?.[lesson.id] ?? []), ...playback()])[0];
                    const limit = first && first[0] < 0.001 ? first[1] * v.duration : 0;
                    if (v.currentTime > limit + 0.5) v.currentTime = limit;
                  }
                  timing.current.last = v.currentTime;
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget,
                    t = timing.current,
                    delta = v.currentTime - t.last;
                  if (!v.seeking && delta > 0 && delta < 3) t.played += delta;
                  t.last = v.currentTime;
                  if (t.played >= 30 && !v.paused) savePlayback();
                }}
                onPause={savePlayback}
              />
              <p>
                {watchedPercent(p.watched?.[lesson.id] ?? [])}% watched at last save ·{' '}
                {lesson.requiredViewing || 0}% required
              </p>
              {lesson.download && (
                <a
                  href={mediaUrl(course, lesson, row.learner.startsWith('a:'), true)}
                  download
                  target="_blank"
                  rel="noreferrer"
                >
                  Download video
                </a>
              )}
            </>
          )}
          {lesson.kind === 'Audio' && <audio controls src={src} />}
          {lesson.kind === 'Image' && <img src={src} alt={lesson.title} referrerPolicy="no-referrer" />}
          {['PDF', 'Link'].includes(lesson.kind) && (
            <a href={src} target="_blank" rel="noreferrer">
              Open {lesson.kind} ↗
            </a>
          )}
          <div className="reading">{lesson.text}</div>
          {p.done[lesson.id] ? (
            <strong className="mint">✓ {lesson.kind === 'Rules' ? 'Acknowledged' : 'Completed'}</strong>
          ) : (
            !locked && (
              <button
                className="gold"
                onClick={async () => {
                  if (
                    (await submit(lesson.kind === 'Rules' ? 'accept' : 'finish', {
                      lesson: lesson.id,
                      ranges: playback(),
                      ...metrics(),
                    })) &&
                    c.lessons[index + 1]
                  )
                    open(c.lessons[index + 1].id);
                }}
              >
                {lesson.kind === 'Rules' ? 'I have read and agree to these rules' : 'Mark lesson complete'}
              </button>
            )
          )}
          <div className="row">
            <button
              disabled={!index}
              onClick={() => {
                savePlayback();
                open(c.lessons[index - 1].id);
              }}
            >
              Previous
            </button>
            <button
              disabled={!c.lessons[index + 1]}
              onClick={() => {
                savePlayback();
                open(c.lessons[index + 1].id);
              }}
            >
              Next
            </button>
          </div>
        </section>
      )}
      {!!c.quiz.length && <Exam key={p.attempts.length} c={c} row={row} send={send} locked={locked} />}
      {s && (
        <section data-slot="card" className="panel stack">
          <h2>
            <MapPin /> In-person training
          </h2>
          {needsBooking(c) &&
            sessions(c).map((slot, i) => (
              <div className="row divider" key={i}>
                <div>
                  <strong>
                    {slot.makeup ? 'Makeup · ' : ''}
                    {slot.venue}
                  </strong>
                  <p>
                    {slot.start.replace('T', ' ')} – {slot.end.replace('T', ' ')} EAT ·{' '}
                    {slot.capacity ? slot.capacity + ' seats' : 'Open capacity'}
                  </p>
                </div>
                <button
                  aria-pressed={p.batch === i}
                  disabled={
                    locked ||
                    slot.cancelled ||
                    !!p.arrival ||
                    p.batch === i ||
                    Date.parse(slot.end + '+03:00') < Date.now()
                  }
                  onClick={() => submit('book', { batch: i })}
                >
                  {slot.cancelled
                    ? 'Cancelled'
                    : p.batch === i
                      ? 'Booked'
                      : Date.parse(slot.end + '+03:00') < Date.now()
                        ? 'Ended'
                        : 'Book session'}
                </button>
              </div>
            ))}
          {s.cancelled && (!needsBooking(c) || p.batch !== undefined) && (
            <strong>Session cancelled. Choose an alternative or contact your instructor.</strong>
          )}
          {!s.cancelled && (!needsBooking(c) || p.batch !== undefined) && (
            <>
              <strong>{s.venue}</strong>
              {s.instructor && <p>Instructor · {s.instructor}</p>}
              {!locked && !p.arrival && (
                <>
                  <details>
                    <summary>Show my attendance QR</summary>
                    <Code value={'training:' + row.id} />
                    <p>Show this code to your instructor.</p>
                  </details>
                  {s.zone && (
                    <>
                      <p>
                        Optional one-time location check. Only a successful check-in and time are saved. Your
                        instructor can also check you in manually.
                      </p>
                      <button
                        onClick={() => {
                          if (!navigator.geolocation) return alert('Use instructor check-in on this device.');
                          navigator.geolocation.getCurrentPosition(
                            ({ coords }) =>
                              submit('gps', {
                                fix: {
                                  lat: coords.latitude,
                                  lng: coords.longitude,
                                  accuracy: coords.accuracy,
                                },
                              }),
                            () => alert('Location unavailable. Ask your instructor to check you in.'),
                            { timeout: 12000, enableHighAccuracy: true, maximumAge: 0 },
                          );
                        }}
                      >
                        Share location once to check in
                      </button>
                    </>
                  )}
                </>
              )}
              {p.arrival && !p.attendance && <strong>Checked in · Awaiting instructor verification</strong>}
              <p>
                {s.start.replace('T', ' ')} – {s.end.replace('T', ' ')} EAT
              </p>
              <p>
                {p.attendance
                  ? 'Attendance verified'
                  : s.requireOnline && !online(c, p)
                    ? 'Complete online training before attending.'
                    : 'Your training lead will verify attendance.'}
              </p>
            </>
          )}
        </section>
      )}
      {p.revoked ? (
        <p data-slot="card" className="panel">
          Certificate revoked. Contact the training desk.
        </p>
      ) : (
        row.certificate &&
        row.completed_at && (
          <>
            <Certificate row={row} c={c} name={name} />
            <button className="gold cert-print" onClick={() => window.print()}>
              <Printer size={18} aria-hidden /> Print or save as PDF
            </button>
          </>
        )
      )}
    </div>
  );
}
