'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { adminFetch } from '@/app/lib/admin/messages';
import { CRITERIA, POINTS, ratingTotal, type Ratings } from '@/app/lib/evaluations/points';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Shift = { id: string; name: string; date: string; team: string; onDuty: number; rated: number };
type Person = { id: string; code: string; name: string; status: string; ratings: Ratings | null; note: string };

const SCALE = ['Poor', 'Fair', 'Good', 'Excellent'];

export default function EvaluationPage() {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftId, setShiftId] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [draft, setDraft] = useState<Record<string, { ratings: Partial<Ratings>; note: string }>>({});
  const [busy, setBusy] = useState('');

  async function loadShifts() {
    const payload = await adminFetch<{ shifts: Shift[] }>('/api/admin/evaluations');
    setShifts(payload.shifts);
    setShiftId((current) => current || payload.shifts.find((s) => s.onDuty > 0)?.id || '');
  }

  async function loadShift(id: string) {
    const payload = await adminFetch<{ people: Person[] }>(`/api/admin/evaluations?shiftId=${id}`);
    setPeople(payload.people);
    setDraft(Object.fromEntries(payload.people.map((p) => [p.id, { ratings: p.ratings ?? {}, note: p.note }])));
  }

  useEffect(() => {
    void loadShifts().catch((reason) => toast.error(reason instanceof Error ? reason.message : 'Could not load shifts'));
  }, []);

  useEffect(() => {
    if (shiftId) void loadShift(shiftId).catch((reason) => toast.error(reason instanceof Error ? reason.message : 'Could not load the shift'));
  }, [shiftId]);

  async function save(person: Person) {
    const entry = draft[person.id];
    setBusy(person.id);
    try {
      await adminFetch('/api/admin/evaluations', {
        method: 'POST',
        body: JSON.stringify({ shiftId, registrationId: person.id, ...entry.ratings, note: entry.note }),
      });
      toast.success(`${person.name} rated`);
      setPeople((list) => list.map((p) => (p.id === person.id ? { ...p, ratings: entry.ratings as Ratings, note: entry.note } : p)));
      setShifts((list) => list.map((s) => (s.id === shiftId && !person.ratings ? { ...s, rated: s.rated + 1 } : s)));
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not save');
    } finally {
      setBusy('');
    }
  }

  const shift = shifts.find((s) => s.id === shiftId);

  return (
    <div className="grid gap-5 p-4 text-white">
      <div>
        <h1 className="text-2xl font-semibold">Daily evaluation</h1>
        <p className="text-sm text-zinc-400">
          Rate everyone who was present or late, about 20 seconds each. Points: {POINTS.present} for present, {POINTS.late} for late,
          plus the four ratings (up to 16).
        </p>
      </div>

      <label className="grid max-w-xl gap-1.5 text-sm">
        <span className="text-zinc-400">Shift</span>
        <select className="h-11 rounded-md border border-white/15 bg-black/40 px-3" value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
          {!shifts.length ? <option value="">No shifts yet</option> : null}
          {shifts.map((s) => (
            <option key={s.id} value={s.id}>
              {/* the shift's own name tells morning from afternoon; the team goes first unless the name has it */}
              {s.team && !s.name.includes(s.team) ? `${s.team} · ${s.name}` : s.name} · {s.rated}/{s.onDuty} rated
            </option>
          ))}
        </select>
      </label>

      {shift && !people.length ? <p className="text-sm text-zinc-400">Nobody was marked present or late on this shift.</p> : null}

      <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {people.map((person) => {
          const entry = draft[person.id] ?? { ratings: {}, note: '' };
          const complete = CRITERIA.every((c) => entry.ratings[c.key]);
          return (
            <article key={person.id} className="grid gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="m-0 min-w-0 truncate font-medium">
                  {person.name} <span className="text-xs font-normal text-zinc-400">{person.code}{person.status === 'late' ? ' · late' : ''}</span>
                </p>
                {person.ratings ? (
                  <span className="text-sm font-semibold text-emerald-400">Rated {ratingTotal(person.ratings)}/16</span>
                ) : (
                  <span className="text-sm text-[#e7c15a]">Not rated</span>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {CRITERIA.map((c) => (
                  <div key={c.key} className="grid gap-1" title={c.hint}>
                    <span className="text-xs text-zinc-400">{c.label}</span>
                    <div className="grid grid-cols-4 gap-1">
                      {SCALE.map((label, i) => {
                        const value = i + 1;
                        const on = entry.ratings[c.key] === value;
                        return (
                          <button
                            key={label}
                            type="button"
                            aria-pressed={on}
                            aria-label={`${c.label}: ${label}`}
                            onClick={() => setDraft({ ...draft, [person.id]: { ...entry, ratings: { ...entry.ratings, [c.key]: value } } })}
                            className={cn('h-9 rounded-md border text-xs', on ? 'border-emerald-400 bg-emerald-400/15 font-semibold' : 'border-white/15 hover:bg-white/5')}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="h-10 min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-3 text-sm"
                  placeholder="Note (optional)"
                  maxLength={600}
                  value={entry.note}
                  onChange={(e) => setDraft({ ...draft, [person.id]: { ...entry, note: e.target.value } })}
                />
                <Button type="button" className="h-10" disabled={!complete || busy === person.id} onClick={() => void save(person)}>
                  {person.ratings ? 'Update' : 'Save'}
                </Button>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
