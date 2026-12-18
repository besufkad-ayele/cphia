import { AudiencePicker } from './audience';
import { useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Clapperboard,
  BookOpen,
  ListChecks,
  MapPin,
  Settings2,
} from 'lucide-react';
import { mediaTypes, curriculum, youtubeId } from '@/app/lib/courses/model';
import type { Course, Curriculum, Lesson, Workspace } from '@/app/lib/courses/model';
import type { Send } from './courses';

const blank: Curriculum = {
  title: '',
  description: '',
  language: 'English',
  minutes: 30,
  instructor: '',
  mandatory: true,
  deadline: '',
  lessons: [],
  quiz: [],
  pass: 80,
  session: null,
};
export function Editor({
  practice,
  data,
  course,
  send,
  close,
}: {
  practice: boolean;
  data: Workspace;
  course?: Course;
  send: Send;
  close: () => void;
}) {
  const [c, set] = useState(course?.content ?? blank);
  const [event, choose] = useState(course?.cohort_id ?? data.events[0]?.id ?? '');
  const videos = c.lessons.filter((l) => l.kind === 'Video').length;
  const tabs = [
    ['Overview', Settings2, null],
    ['Videos', Clapperboard, videos],
    ['Lessons', BookOpen, c.lessons.length - videos],
    ['Quizzes', ListChecks, c.quiz.length],
    ['Physical Training', MapPin, c.session ? 1 + (c.batches?.length ?? 0) : 0],
  ] as const;
  const [tab, show] = useState<string>('Overview');
  const [error, alert] = useState('');
  const video = tab === 'Videos';
  function addLesson() {
    patch({
      lessons: [
        ...c.lessons,
        {
          id: crypto.randomUUID(),
          module: c.lessons.at(-1)?.module || 'Module 1',
          title: '',
          text: '',
          kind: video ? 'Video' : 'Text',
          url: '',
          download: false,
          requiredViewing: video && c.mandatory ? 90 : 0,
        },
      ],
    });
  }
  const patch = (changes: Partial<Curriculum>) => set({ ...c, ...changes });
  const edit = (id: string, changes: Partial<Lesson>) =>
    patch({ lessons: c.lessons.map((l) => (l.id === id ? { ...l, ...changes } : l)) });
  function move(i: number, delta: number) {
    const items = [...c.lessons];
    items.splice(i + delta, 0, ...items.splice(i, 1));
    patch({ lessons: items });
  }
  const [uploading, upload] = useState(false),
    [fileError, showError] = useState('');
  async function attach(l: Lesson, file: File) {
    showError('');
    if (!mediaTypes[l.kind][file.type] || file.size > 52428800) {
      showError('Select a supported file of 50 MB or less.');
      return;
    }
    upload(true);
    try {
      const result = await fetch('/api/admin/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upload', mime: file.type }),
      });
      if (!result.ok) throw Error('Could not prepare the upload.');
      const intent = await result.json();
      const sent = await fetch(intent.url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!sent.ok) throw Error('Upload failed. Try again or use a direct URL.');
      edit(l.id, { file: intent.file, url: '' });
    } catch (e) {
      showError((e as Error).message);
    } finally {
      upload(false);
    }
  }
  const sessions = c.session ? [c.session, ...(c.batches ?? [])] : [];
  function changeSessions(next: typeof sessions) {
    patch({ session: next[0] ?? null, batches: next.slice(1) });
  }
  function addSession() {
    changeSessions([
      ...sessions,
      { venue: '', start: '', end: '', requireOnline: c.session?.requireOnline ?? true, capacity: 0 },
    ]);
  }
  const prerequisites = data.courses.filter(
    (item) => item.cohort_id === event && item.status === 'published' && item.id !== course?.id,
  );

  const updateQuestion = (index: number, values: Partial<Curriculum['quiz'][number]>) =>
    patch({ quiz: c.quiz.map((q, i) => (i === index ? { ...q, ...values } : q)) });
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const invalid = curriculum.safeParse(c);
        if (!event || !invalid.success) {
          const path = invalid.success ? [] : invalid.error.issues[0].path;
          const group =
            path[0] === 'lessons'
              ? c.lessons[Number(path[1])]?.kind === 'Video'
                ? 'Videos'
                : 'Lessons'
              : path[0] === 'quiz'
                ? 'Quizzes'
                : path[0] === 'session' || path[0] === 'batches'
                  ? 'Physical Training'
                  : 'Overview';
          show(group);
          alert(
            !event
              ? 'Select an event.'
              : group +
                  ' · ' +
                  path.join(' / ') +
                  ' — ' +
                  (!invalid.success ? invalid.error.issues[0].message : ''),
          );
          return;
        }
        if (
          await send({
            action: 'save',
            content: c,
            event,
            id: course?.id || undefined,
            revision: course?.revision,
          })
        )
          close();
      }}
    >
      <fieldset className="stack" disabled={uploading}>
        <div className="row">
          <h2>{c.edition ? 'Edit version ' + c.edition.number : course?.id ? 'Edit draft' : 'New course'}</h2>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </div>
        <nav className="editor-tabs" aria-label="Course editor">
          {tabs.map(([name, Icon, count]) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => {
                show(name);
                alert('');
              }}
            >
              <Icon />
              <span>{name}</span>
              {count !== null && <b>{count}</b>}
            </button>
          ))}
        </nav>
        {error && (
          <p role="alert" className="feedback problem">
            {error}
          </p>
        )}
        {tab === 'Overview' && (
          <>
            <section data-slot="card" className="panel stack">
              {c.edition && (
                <>
                  <p>
                    Based on v{c.edition.from}. Publishing preserves earlier results. Assign this version
                    separately to request fresh training.
                  </p>
                  <label>
                    What changed in this version?
                    <textarea
                      value={c.releaseNotes ?? ''}
                      maxLength={1200}
                      placeholder="Summarize updates for participants before publishing"
                      onChange={(e) => patch({ releaseNotes: e.target.value })}
                    />
                  </label>
                </>
              )}
              <label>
                Course title
                <input
                  required
                  maxLength={150}
                  placeholder="Volunteer orientation"
                  value={c.title}
                  onChange={(e) => patch({ title: e.target.value })}
                />
              </label>
              <div className="pair">
                <label>
                  Event
                  <select
                    required
                    disabled={!!c.edition}
                    value={event}
                    onChange={(e) => {
                      choose(e.target.value);
                      patch({ prerequisites: [], audience: undefined });
                    }}
                  >
                    <option value="">Choose event</option>
                    {data.events.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Deadline (EAT)
                  <input
                    type="date"
                    value={c.deadline}
                    onChange={(e) => patch({ deadline: e.target.value })}
                  />
                </label>
              </div>
            </section>
            {data.manage && (
              <AudiencePicker
                key={event}
                event={event}
                data={data}
                value={c.audience}
                change={(audience) => patch({ audience })}
              />
            )}
            <section data-slot="card" className="panel stack">
              <div className="pair">
                {' '}
                <label>
                  Instructor
                  <input value={c.instructor} onChange={(e) => patch({ instructor: e.target.value })} />
                </label>
                <label>
                  Language
                  <input required value={c.language} onChange={(e) => patch({ language: e.target.value })} />
                </label>
                <label>
                  Estimated minutes
                  <input
                    type="number"
                    min={0}
                    required
                    value={c.minutes}
                    onChange={(e) => patch({ minutes: +e.target.value })}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={c.mandatory}
                    onChange={(e) => patch({ mandatory: e.target.checked })}
                  />
                  Required for deployment
                </label>
              </div>{' '}
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!c.leaderboard}
                  onChange={(e) => patch({ leaderboard: e.target.checked })}
                />
                Offer an anonymous leaderboard (participants opt in)
              </label>
              <label>
                Overview and objectives
                <textarea value={c.description} onChange={(e) => patch({ description: e.target.value })} />
              </label>
              <label>
                Certificate signatory
                <input
                  placeholder="Authorized name and title"
                  value={c.signatory ?? ''}
                  onChange={(e) => patch({ signatory: e.target.value })}
                />
              </label>
              {!!prerequisites.length && (
                <div>
                  <h3>Learning path</h3>
                  <p>These courses must be completed first.</p>
                  {prerequisites.map((item) => (
                    <label key={item.id} className="check">
                      <input
                        type="checkbox"
                        checked={c.prerequisites?.includes(item.id) ?? false}
                        onChange={(e) =>
                          patch({
                            prerequisites: e.target.checked
                              ? [...(c.prerequisites ?? []), item.id]
                              : (c.prerequisites ?? []).filter((id) => id !== item.id),
                          })
                        }
                      />
                      {item.content.title}
                    </label>
                  ))}
                </div>
              )}
              {!!c.lessons.length && (
                <div>
                  <h3>Learning order</h3>
                  {c.lessons.map((l, i) => (
                    <div className="row divider" key={l.id}>
                      <span>
                        {i + 1}. {l.title || l.kind}
                      </span>
                      <div className="actions">
                        <button type="button" aria-label="Earlier" disabled={!i} onClick={() => move(i, -1)}>
                          <ArrowUp />
                        </button>
                        <button
                          type="button"
                          aria-label="Later"
                          disabled={i === c.lessons.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
        {(video || tab === 'Lessons') && (
          <>
            <div className="row">
              <h2>{video ? 'Course videos' : 'Lessons and rules'}</h2>
              <button className="gold" type="button" onClick={addLesson}>
                <Plus />
                {video ? 'Add video' : 'Add lesson'}
              </button>
            </div>
            <p>
              {video
                ? practice
                  ? 'Practice mode supports YouTube and direct HTTPS video links. Uploads are available in live courses.'
                  : 'Upload an MP4 or WebM file, or paste a YouTube or direct HTTPS video link.'
                : 'Add text, rules, PDFs, images, audio or links. Arrange the full course under Overview.'}
            </p>
            {c.lessons.map(
              (l, i) =>
                (l.kind === 'Video') === video && (
                  <section data-slot="card" className="panel stack" key={l.id}>
                    <div className="row">
                      <strong>Lesson {i + 1}</strong>
                      <div className="actions">
                        <button type="button" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}>
                          <ArrowUp />
                        </button>
                        <button
                          type="button"
                          aria-label="Move down"
                          disabled={i === c.lessons.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove lesson"
                          onClick={() => patch({ lessons: c.lessons.filter((item) => item !== l) })}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                    <div className="pair">
                      <label>
                        Module
                        <input
                          required
                          value={l.module}
                          onChange={(e) => edit(l.id, { module: e.target.value })}
                        />
                      </label>
                      {!video && (
                        <label>
                          Format
                          <select
                            value={l.kind}
                            onChange={(e) =>
                              edit(l.id, {
                                kind: e.target.value as Lesson['kind'],
                                requiredViewing: e.target.value === 'Video' && c.mandatory ? 90 : 0,
                                url: '',
                                file: undefined,
                                download: false,
                              })
                            }
                          >
                            {['Text', 'Rules', 'PDF', 'Image', 'Audio', 'Link'].map((k) => (
                              <option key={k}>{k}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                    <label>
                      {video ? 'Video title' : 'Lesson title'}
                      <input
                        required
                        value={l.title}
                        onChange={(e) => edit(l.id, { title: e.target.value })}
                      />
                    </label>
                    {!practice && mediaTypes[l.kind] && (
                      <label>
                        {l.file ? 'File attached · replace file' : 'Upload file · up to 50 MB'}
                        <input
                          type="file"
                          accept={Object.keys(mediaTypes[l.kind]).join(',')}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void attach(l, file);
                          }}
                        />
                      </label>
                    )}
                    {!['Text', 'Rules'].includes(l.kind) && (
                      <label>
                        {l.kind} URL · {l.kind === 'Video' ? 'YouTube or direct HTTPS link' : 'direct HTTPS link'}
                        <input
                          type="url"
                          placeholder="https://"
                          value={l.url}
                          onChange={(e) => edit(l.id, { url: e.target.value, file: undefined })}
                        />
                      </label>
                    )}
                    {l.kind === 'Video' && !l.file && youtubeId(l.url) && (
                      <p>Plays in YouTube's player. Viewing can't be tracked, so volunteers finish it with Mark lesson complete.</p>
                    )}
                    {l.kind === 'Video' && !(!l.file && youtubeId(l.url)) && (
                      <div className="pair">
                        <label>
                          Required viewing (%)
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={l.requiredViewing ?? 0}
                            onChange={(e) => edit(l.id, { requiredViewing: Number(e.target.value) })}
                          />
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={l.download}
                            onChange={(e) => edit(l.id, { download: e.target.checked })}
                          />
                          Offer download where supported
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={!!l.preventSkip}
                            onChange={(e) => edit(l.id, { preventSkip: e.target.checked })}
                          />
                          Prevent skipping ahead
                        </label>
                      </div>
                    )}
                    <label>
                      {l.kind === 'Rules' ? 'Rules for acknowledgment' : 'Lesson text or transcript'}
                      <textarea
                        rows={5}
                        value={l.text}
                        onChange={(e) => edit(l.id, { text: e.target.value })}
                      />
                    </label>
                  </section>
                ),
            )}
          </>
        )}
        {tab === 'Quizzes' && (
          <section data-slot="card" className="panel stack">
            <div className="row">
              <h2>Question bank</h2>
              <button
                className="gold"
                type="button"
                onClick={() => patch({ quiz: [...c.quiz, { question: '', options: ['', ''], answer: 0 }] })}
              >
                <Plus />
                Add question
              </button>
            </div>
            <p>Choose question types and scoring. Zero means no limit or waiting period.</p>
            <div className="pair">
              {(
                [
                  ['minutesLimit', 'Time limit (minutes)', 480],
                  ['maxAttempts', 'Maximum attempts', 100],
                  ['retryMinutes', 'Wait before retry (minutes)', 10080],
                  ['draw', 'Questions per attempt (0 = all)', c.quiz.length],
                ] as const
              ).map(([key, label, max]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    min={0}
                    max={max}
                    value={c[key] ?? 0}
                    onChange={(e) => patch({ [key]: +e.target.value })}
                  />
                </label>
              ))}
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!c.shuffle}
                  onChange={(e) => patch({ shuffle: e.target.checked })}
                />
                Shuffle questions and options
              </label>
            </div>
            {!!c.quiz.length && (
              <label>
                Passing score (%)
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={c.pass}
                  onChange={(e) => patch({ pass: +e.target.value })}
                />
              </label>
            )}
            {c.quiz.map((q, i) => (
              <div key={i} className="stack divider">
                <label>
                  Question {i + 1}
                  <input
                    required
                    value={q.question}
                    onChange={(e) => updateQuestion(i, { question: e.target.value })}
                  />
                </label>
                <label>
                  Question type
                  <select
                    value={q.type ?? 'choice'}
                    onChange={(e) => {
                      const type = e.target.value as typeof q.type;
                      updateQuestion(i, {
                        type,
                        answer: 0,
                        options: type === 'boolean' ? ['True', 'False'] : ['', ''],
                      });
                    }}
                  >
                    <option value="choice">Multiple choice</option>
                    <option value="boolean">True or false</option>
                    <option value="written">Short answer · manual grading</option>
                  </select>
                </label>
                <label>
                  Explanation after grading
                  <textarea
                    value={q.explanation ?? ''}
                    onChange={(e) => updateQuestion(i, { explanation: e.target.value })}
                  />
                </label>
                {q.type !== 'written' && (
                  <>
                    <p>Select the correct answer.</p>
                    {q.options.map((o, j) => (
                      <div key={j} className="check">
                        <input
                          aria-label={'Correct answer ' + (j + 1)}
                          type="radio"
                          name={'correct' + i}
                          checked={q.answer === j}
                          onChange={() => updateQuestion(i, { answer: j })}
                        />
                        <input
                          required
                          readOnly={q.type === 'boolean'}
                          aria-label={'Option ' + (j + 1)}
                          value={o}
                          onChange={(e) =>
                            updateQuestion(i, {
                              options: q.options.map((v, n) => (n === j ? e.target.value : v)),
                            })
                          }
                        />
                      </div>
                    ))}
                    {q.type !== 'boolean' && (
                      <button
                        type="button"
                        disabled={q.options.length >= 6}
                        onClick={() => updateQuestion(i, { options: [...q.options, ''] })}
                      >
                        Add choice
                      </button>
                    )}
                  </>
                )}
                <div className="actions">
                  <button type="button" onClick={() => patch({ quiz: c.quiz.filter((item) => item !== q) })}>
                    Remove question
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
        {tab === 'Physical Training' && (
          <>
            <div className="row">
              <h2>In-person sessions</h2>
              <button className="gold" type="button" onClick={addSession}>
                <Plus />
                Add session
              </button>
            </div>
            <p>
              Participants attend one session. Add alternative batches or a makeup session. Times use Addis
              Ababa time.
            </p>
            {sessions.map((session, i) => {
              function update(changes: Partial<typeof session>) {
                changeSessions(sessions.map((s, j) => (i === j ? { ...s, ...changes } : s)));
              }
              return (
                <section data-slot="card" className="panel stack" key={i}>
                  <div className="row">
                    <strong>Session {i + 1}</strong>
                    <button type="button" onClick={() => changeSessions(sessions.filter((_, j) => j !== i))}>
                      Remove session
                    </button>
                  </div>
                  <label>
                    Venue and room
                    <input
                      required
                      value={session.venue}
                      onChange={(e) => update({ venue: e.target.value })}
                    />
                  </label>
                  <label>
                    Session instructor
                    <input
                      value={session.instructor ?? ''}
                      placeholder={c.instructor || 'Course instructor'}
                      onChange={(e) => update({ instructor: e.target.value })}
                    />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!session.zone}
                      onChange={(e) =>
                        update({ zone: e.target.checked ? { lat: 0, lng: 0, radius: 100 } : undefined })
                      }
                    />
                    Allow one-time GPS check-in
                  </label>
                  {session.zone && (
                    <div className="pair">
                      {(['lat', 'lng', 'radius'] as const).map((k) => (
                        <label key={k}>
                          {k === 'lat' ? 'Latitude' : k === 'lng' ? 'Longitude' : 'Radius in metres'}
                          <input
                            type="number"
                            step="any"
                            required
                            value={session.zone![k]}
                            onChange={(e) => update({ zone: { ...session.zone!, [k]: +e.target.value } })}
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="pair">
                    {(['start', 'end'] as const).map((k) => (
                      <label key={k}>
                        {k === 'start' ? 'Start' : 'End'} (EAT)
                        <input
                          required
                          type="datetime-local"
                          value={session[k]}
                          onChange={(e) => update({ [k]: e.target.value })}
                        />
                      </label>
                    ))}
                    <label>
                      Capacity (0 = unlimited)
                      <input
                        type="number"
                        min={0}
                        value={session.capacity ?? 0}
                        onChange={(e) => update({ capacity: +e.target.value })}
                      />
                    </label>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={!!session.makeup}
                        onChange={(e) => update({ makeup: e.target.checked })}
                      />
                      Makeup session
                    </label>
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={session.requireOnline}
                      onChange={(e) => update({ requireOnline: e.target.checked })}
                    />
                    Require online completion before attendance
                  </label>
                </section>
              );
            })}
          </>
        )}
        <button className="gold" type="submit">
          Save draft
        </button>
      </fieldset>
      {(uploading || fileError) && (
        <div role="status" className="feedback">
          {uploading ? 'Uploading…' : fileError}
        </div>
      )}
    </form>
  );
}
