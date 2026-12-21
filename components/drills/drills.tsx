'use client';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Radio, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Coverage, Gap } from '@/app/lib/drills/model';

const drillCard = 'rounded-2xl border-2 border-dashed border-amber-400/70 bg-amber-500/10 p-5';
function usePoll<T>(url: string, every: (data: T | undefined) => number) {
  const [data, set] = useState<T>();
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw Error(body.message || 'Unavailable.');
      setError('');
      set(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unavailable.');
    }
  }, [url]);
  const wait = every(data);
  useEffect(() => {
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(refresh, wait);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [load, wait]);
  return { data, error, load };
}
async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(result.message || 'Please retry.');
  return result;
}
const DrillLabel = () => (
  <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-200">Drill · practice only · not an emergency</p>
);

/** The volunteer's drill card: one tap to say they are reachable. */
export function VolunteerDrill() {
  type State = { drill: string | null; checkedIn?: boolean; answeredBy?: string | null };
  const { data, load } = usePoll<State>('/api/portal/drill', (d) => (d?.drill ? 15000 : 60000));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!data?.drill) return null;
  return (
    <section className={drillCard + ' lg:col-span-2'} aria-label="Chain drill">
      <DrillLabel />
      {!data.checkedIn ? (
        <>
          <h2 className="mt-2 text-lg font-semibold">Are you reachable?</h2>
          <p className="mt-1 text-sm">
            The event team is checking that every volunteer can reach their captain. Tap the button. Nothing else to do.
          </p>
          <Button
            className="mt-3 h-12 w-full sm:w-auto"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await post('/api/portal/drill', {});
                await load();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Radio aria-hidden /> I&apos;m here
          </Button>
          {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
        </>
      ) : data.answeredBy ? (
        <p className="mt-2 flex items-center gap-2 font-medium">
          <CheckCircle2 aria-hidden className="text-emerald-400" /> Checked in and answered by {data.answeredBy}. Thank you.
        </p>
      ) : (
        <p className="mt-2 text-sm" aria-live="polite">
          Checked in. Waiting for your captain to answer.
        </p>
      )}
    </section>
  );
}

/** A captain's or supervisor's drill card: the check-ins waiting for them. */
export function LeadDrill() {
  type Pending = { drill: string; team: string; volunteer: string; name: string; checkedIn: string; stage: string };
  type State = { pending: Pending[]; active?: { id: string; endsAt: string }[] };
  const { data, load } = usePoll<State>('/api/admin/drills', (d) => (d?.active?.length ? 10000 : 60000));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  if (!data?.active?.length) return null;
  const answer = async (list: Pending[]) => {
    setBusy(true);
    setNote('');
    try {
      let answered = 0;
      for (const drill of [...new Set(list.map((p) => p.drill))])
        answered += (await post('/api/admin/drills', {
          action: 'answer',
          drill,
          volunteers: list.filter((p) => p.drill === drill).map((p) => p.volunteer),
        })).answered;
      setNote('Answered ' + answered + '.');
      await load();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={drillCard + ' mb-5'} aria-label="Chain drill">
      <DrillLabel />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {data.pending.length
            ? data.pending.length + (data.pending.length === 1 ? ' check-in waits' : ' check-ins wait') + ' for you'
            : 'Drill running · nobody waiting for you'}
        </h2>
        {!!data.pending.length && (
          <Button disabled={busy} onClick={() => void answer(data.pending)}>
            Answer all {data.pending.length}
          </Button>
        )}
      </div>
      {note && <p role="status" className="mt-2 text-sm">{note}</p>}
      <ul className="mt-3 grid gap-2">
        {data.pending.slice(0, 50).map((p) => (
          <li key={p.drill + p.team + p.volunteer} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2 text-sm">
            <span>
              {p.name}
              {p.stage !== 'captain' && <span className="text-amber-200"> · their captain did not answer</span>}
            </span>
            <Button variant="outline" disabled={busy} onClick={() => void answer([p])}>
              Answer
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const tone = {
  green: 'border-emerald-400/50 bg-emerald-500/10',
  amber: 'border-amber-400/60 bg-amber-500/10',
  red: 'border-rose-400/60 bg-rose-500/10',
  grey: 'border-white/15 bg-white/5',
};
const gapText: Record<Gap['kind'], (g: Gap) => string> = {
  'no supervisor': () => 'No supervisor: nobody above the captains',
  'no captain': (g) => g.count + (g.count === 1 ? ' volunteer has' : ' volunteers have') + ' no captain',
  'captain without phone': (g) => 'Captain ' + g.who + ' has no phone registered for notifications',
  'supervisor without phone': (g) => 'Supervisor ' + g.who + ' has no phone registered for notifications',
  'captain did not answer': (g) => 'Captain ' + g.who + ' did not answer ' + g.count + ' within 2 minutes',
  'volunteers without phone': (g) => g.count + (g.count === 1 ? ' volunteer has' : ' volunteers have') + ' no phone registered',
  'reached admins': (g) => g.count + ' check-in' + (g.count === 1 ? '' : 's') + ' reached admins unanswered',
};
type Desk = {
  manager: boolean;
  events?: { id: string; code: string; name: string }[];
  teams?: { id: string; name: string; cohort_id: string }[];
  recent?: { id: string; started_at: string; started_name: string; live: boolean }[];
  shown?: { id: string; event: string; ends_at: string; started_at: string; live: boolean; coverage: Coverage } | null;
};

/** The event desk: start a drill, watch the chain carry, and see every broken link. */
export function DrillDesk() {
  const [pick, setPick] = useState('');
  const url = '/api/admin/drills' + (pick ? '?drill=' + pick : '');
  const { data, error, load } = usePoll<Desk>(url, (d) => (d?.shown?.live ? 10000 : 60000));
  const [event, setEvent] = useState('');
  const [teams, setTeams] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  if (error && !data) return null;
  if (!data?.manager) return null;
  const chosenEvent = event || data.events?.[0]?.id || '';
  const options = (data.teams ?? []).filter((t) => t.cohort_id === chosenEvent);
  const shown = data.shown;
  const act = async (body: unknown, done: string) => {
    setBusy(true);
    setNote('');
    try {
      const r = await post('/api/admin/drills', body);
      setNote(done.replace('{n}', String(r.volunteers ?? '')));
      setPick('');
      await load();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const c = shown?.coverage;
  return (
    <details className="mb-5 rounded-2xl border border-white/10 bg-black/25 p-5" open={!!shown?.live}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-lg font-semibold">
        <ShieldAlert aria-hidden size={20} /> Chain drill
        {shown?.live && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-black">RUNNING</span>}
      </summary>
      <p className="mt-2 text-sm text-zinc-400">
        Test the real chain before the event. Volunteers tap &quot;I&apos;m here&quot;, captains answer, and unanswered
        check-ins go to the supervisor after 2 minutes and to admins after 5. Drills never appear in incident reports. The
        result is a coverage check, not anyone&apos;s score.
      </p>
      {!shown?.live && (
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <div className="grid gap-2">
            <select
              aria-label="Event"
              className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
              value={chosenEvent}
              onChange={(e) => {
                setEvent(e.target.value);
                setTeams([]);
              }}
            >
              {(data.events ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.code} · {e.name}
                </option>
              ))}
            </select>
            {options.length > 1 && (
              <details className="text-sm">
                <summary className="min-h-10 cursor-pointer content-center">
                  {teams.length ? teams.length + ' of ' + options.length + ' teams' : 'Whole event'} · choose teams
                </summary>
                <div className="mt-2 grid max-h-48 gap-1 overflow-auto">
                  {options.map((t) => (
                    <label key={t.id} className="flex min-h-9 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={teams.includes(t.id)}
                        onChange={() => setTeams(teams.includes(t.id) ? teams.filter((x) => x !== t.id) : [...teams, t.id])}
                      />
                      {t.name}
                    </label>
                  ))}
                </div>
              </details>
            )}
          </div>
          <Button
            className="h-11"
            disabled={busy || !chosenEvent}
            onClick={() => {
              if (window.confirm('Start a 30-minute chain drill? Every volunteer in scope gets a practice push.'))
                void act({ action: 'start', event: chosenEvent, teams }, 'Drill started for {n} volunteers.');
            }}
          >
            Start drill
          </Button>
        </div>
      )}
      {note && <p role="status" className="mt-3 text-sm">{note}</p>}
      {!!data.recent?.length && (
        <label className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          Showing
          <select className="h-10 rounded-md border border-white/15 bg-black/40 px-2" value={shown?.id ?? ''} onChange={(e) => setPick(e.target.value)}>
            {data.recent.map((d) => (
              <option key={d.id} value={d.id}>
                {new Date(d.started_at).toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                {d.started_name}
                {d.live ? ' · running' : ''}
              </option>
            ))}
          </select>
          {shown?.live && (
            <Button variant="outline" disabled={busy} onClick={() => void act({ action: 'end', drill: shown.id }, 'Drill ended.')}>
              End drill
            </Button>
          )}
        </label>
      )}
      {c && (
        <div className="mt-4 grid gap-4">
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
            {(
              [
                ['Volunteers', c.totals.volunteers],
                ['Checked in', c.totals.checkedIn],
                ['Captain answered', c.totals.byCaptain],
                ['Supervisor answered', c.totals.bySupervisor],
                ['Reached admins', c.totals.reachedAdmins],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="rounded-xl border border-white/10 p-3">
                <p className="text-2xl font-semibold tabular-nums">{n}</p>
                <p className="text-xs text-zinc-400">{label}</p>
              </div>
            ))}
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Coverage map</h3>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {c.teams.map((t) => (
                <li key={t.id} className={'rounded-xl border p-3 text-sm ' + tone[t.status]}>
                  <p className="font-semibold">{t.name}</p>
                  <p className="tabular-nums">
                    {t.checkedIn}/{t.volunteers} checked in · {t.byCaptain + t.bySupervisor} answered
                    {t.medianSeconds !== null && ' · median ' + Math.floor(t.medianSeconds / 60) + ':' + String(t.medianSeconds % 60).padStart(2, '0')}
                  </p>
                  {(t.bySupervisor > 0 || t.reachedAdmins > 0 || t.waiting > 0) && (
                    <p className="text-xs text-zinc-300">
                      {[t.bySupervisor && t.bySupervisor + ' by supervisor', t.reachedAdmins && t.reachedAdmins + ' reached admins', t.waiting && t.waiting + ' waiting']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {!!c.gaps.length && (
            <div>
              <h3 className="mb-2 font-semibold">Broken links to fix · {c.gaps.length}</h3>
              <ul className="grid gap-1 text-sm">
                {c.gaps.map((g, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="shrink-0 font-medium">{g.teamName}</span>
                    <span className="text-zinc-300">{gapText[g.kind](g)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </details>
  );
}
