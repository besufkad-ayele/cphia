'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Search } from 'lucide-react';
import { adminFetch } from '@/app/lib/admin/messages';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Item = {
  registration: {
    id: string;
    registrationId: string;
    name: string;
    sex: string | null;
    age: number | null;
    region: string | null;
    profession: string | null;
    education: string | null;
    sector: string | null;
    status: string;
    submittedAt: string;
    languages: string[];
    photoUrl: string | null;
  };
  interview: {
    status: 'assigned' | 'done';
    score: number | null;
    notes: string;
    interviewerId: string | null;
    interviewer: string | null;
    assignedAt: string | null;
    interviewedAt: string | null;
  } | null;
};

type Payload = {
  view?: 'mine' | 'all';
  canAssign?: boolean;
  items: Item[];
  unassigned?: number | null;
  interviewers: Array<{ id: string; name: string }>;
};

const field = 'h-11 rounded-md border border-white/15 bg-black/40 px-3 text-sm';

function Status({ item }: { item: Item }) {
  if (!item.interview) return <span className="text-zinc-400">Not assigned</span>;
  if (item.interview.status === 'done') return <span className="font-semibold text-emerald-400">{item.interview.score}/100</span>;
  return <span className="text-[#e7c15a]">Waiting</span>;
}

export default function InterviewsPage() {
  const [view, setView] = useState<'mine' | 'all'>('mine');
  const [data, setData] = useState<Payload>({ items: [], interviewers: [] });
  const [canAssign, setCanAssign] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Item[] | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [score, setScore] = useState(50);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [spread, setSpread] = useState<string[]>([]);
  const [limit, setLimit] = useState('');

  async function load(next = view) {
    const payload = await adminFetch<Payload>(`/api/admin/interviews?view=${next}`);
    setData(payload);
    setCanAssign(Boolean(payload.canAssign));
  }

  useEffect(() => {
    void load().catch((reason) => toast.error(reason instanceof Error ? reason.message : 'Could not load interviews'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  async function search() {
    if (!q.trim()) {
      setResults(null);
      return;
    }
    const payload = await adminFetch<Payload>(`/api/admin/interviews?q=${encodeURIComponent(q.trim())}`);
    setResults(payload.items);
  }

  function pick(item: Item) {
    setOpen(item);
    setScore(item.interview?.score ?? 50);
    setNotes(item.interview?.notes ?? '');
  }

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await adminFetch('/api/admin/interviews', { method: 'POST', body: JSON.stringify(body) });
      toast.success(done);
      await load();
      if (results) await search();
      return true;
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not save');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!open) return;
    const ok = await act({ action: 'score', registrationId: open.registration.id, score, notes }, 'Interview saved');
    if (ok) setOpen(null);
  }

  const list = results ?? data.items;

  return (
    <div className="grid gap-5 p-4 text-white">
      <div>
        <h1 className="text-2xl font-semibold">Interviews</h1>
        <p className="text-sm text-zinc-400">Score each applicant out of 100 and write what you saw. Your write-up is what the desk reads when deciding.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant={view === 'mine' && !results ? 'default' : 'outline'} className="h-10" onClick={() => { setResults(null); setQ(''); setView('mine'); }}>
          My interviews
        </Button>
        {canAssign ? (
          <Button type="button" variant={view === 'all' && !results ? 'default' : 'outline'} className="h-10" onClick={() => { setResults(null); setQ(''); setView('all'); }}>
            All interviews
          </Button>
        ) : null}
        <form
          className="ml-auto flex min-w-0 flex-1 items-center gap-2 sm:max-w-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void search().catch((reason) => toast.error(reason instanceof Error ? reason.message : 'Search failed'));
          }}
        >
          <input className={cn(field, 'min-w-0 flex-1')} placeholder="Find an applicant: name, ID or phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button type="submit" variant="outline" className="h-11" aria-label="Search"><Search className="size-4" /></Button>
        </form>
      </div>

      {canAssign && view === 'all' && !results ? (
        <section className="grid gap-3 rounded-2xl border border-white/10 bg-black/25 p-4">
          <div>
            <h2 className="text-base font-semibold">Spread the queue</h2>
            <p className="text-sm text-zinc-400">
              {data.unassigned ?? 0} applicant{data.unassigned === 1 ? '' : 's'} waiting for an interviewer. Pick interviewers and they get an even share, oldest applications first.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.interviewers.map((person) => {
              const on = spread.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSpread(on ? spread.filter((id) => id !== person.id) : [...spread, person.id])}
                  className={cn('h-10 rounded-lg border px-3 text-sm', on ? 'border-emerald-400 bg-emerald-400/15' : 'border-white/15 hover:bg-white/5')}
                >
                  {person.name}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input className={cn(field, 'w-40')} inputMode="numeric" placeholder="How many (all)" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ''))} />
            <Button
              type="button"
              className="h-11"
              disabled={busy || !spread.length || !data.unassigned}
              onClick={() => void act({ action: 'distribute', interviewerIds: spread, limit: limit ? Number(limit) : undefined }, 'Interviews shared out')}
            >
              Share out evenly
            </Button>
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <section className="grid content-start gap-2">
          {results ? <p className="text-sm text-zinc-400">{results.length} match{results.length === 1 ? '' : 'es'} for “{q}”</p> : null}
          {list.map((item) => (
            <article
              key={item.registration.id}
              className={cn('flex items-center gap-3 rounded-xl border px-3 py-2.5', open?.registration.id === item.registration.id ? 'border-emerald-400/60 bg-emerald-400/5' : 'border-white/10 bg-black/20')}
            >
              {item.registration.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.registration.photoUrl} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
              ) : (
                <span className="size-11 shrink-0 rounded-lg bg-white/10" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{item.registration.name}</p>
                <p className="truncate text-xs text-zinc-400">
                  {item.registration.registrationId} · {item.registration.sector || 'No sector'}
                  {view === 'all' && item.interview?.interviewer ? ` · ${item.interview.interviewer}` : ''}
                </p>
              </div>
              <div className="shrink-0 text-right text-sm"><Status item={item} /></div>
              {results && canAssign && item.interview?.status !== 'done' ? (
                <select
                  className={cn(field, 'h-10 w-32 shrink-0')}
                  value=""
                  aria-label="Assign to"
                  onChange={(e) => e.target.value && void act({ action: 'assign', registrationIds: [item.registration.id], interviewerId: e.target.value }, 'Assigned')}
                >
                  <option value="">Assign to…</option>
                  {data.interviewers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select>
              ) : null}
              <Button type="button" variant="outline" className="h-10 shrink-0" onClick={() => pick(item)}>
                {item.interview?.status === 'done' ? 'Open' : 'Interview'}
              </Button>
            </article>
          ))}
          {!list.length ? (
            <p className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-zinc-400">
              {results ? 'No applicant matches that search.' : view === 'mine' ? 'Nobody is assigned to you yet. Search for an applicant to interview them.' : 'No interviews yet. Share out the queue above.'}
            </p>
          ) : null}
        </section>

        {open ? (
          <section className="grid content-start gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 lg:sticky lg:top-4">
            <div className="flex items-start gap-3">
              {open.registration.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={open.registration.photoUrl} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
              ) : null}
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">{open.registration.name}</h2>
                <p className="text-sm text-zinc-400">{open.registration.registrationId}</p>
              </div>
            </div>
            <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
              {[
                ['Sex, age', [open.registration.sex, open.registration.age].filter(Boolean).join(', ')],
                ['Region', open.registration.region],
                ['Profession', open.registration.profession],
                ['Education', open.registration.education],
                ['Sector', open.registration.sector],
                ['Languages', open.registration.languages.join(', ')],
              ].map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-zinc-400">{label}</dt>
                  <dd className="m-0">{value || 'Not given'}</dd>
                </div>
              ))}
            </dl>

            {open.interview?.status === 'done' && open.interview.interviewer ? (
              <p className="text-sm text-zinc-400">Scored by {open.interview.interviewer}{open.interview.interviewedAt ? ` on ${new Date(open.interview.interviewedAt).toLocaleDateString()}` : ''}.</p>
            ) : null}

            <label className="grid gap-2">
              <span className="flex items-baseline justify-between text-sm font-medium">
                Score <span className="text-2xl font-semibold tabular-nums">{score}<span className="text-sm text-zinc-400">/100</span></span>
              </span>
              <input type="range" min={0} max={100} value={score} onChange={(e) => setScore(Number(e.target.value))} className="accent-emerald-400" />
              <input
                type="number"
                min={0}
                max={100}
                className={cn(field, 'w-28')}
                value={score}
                onChange={(e) => setScore(Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))))}
                aria-label="Score out of 100"
              />
            </label>
            <label className="grid gap-2">
              <span className="text-sm font-medium">What you saw</span>
              <textarea
                className="min-h-40 rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm"
                maxLength={4000}
                placeholder="How they communicated, their languages, attitude, how they handled the questions, which role suits them…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <div className="flex gap-2">
              <Button type="button" className="h-11" disabled={busy || !notes.trim()} onClick={() => void save()}>
                {open.interview?.status === 'done' ? 'Update interview' : 'Save interview'}
              </Button>
              <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(null)}>Close</Button>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
