'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { adminFetch } from '@/app/lib/admin/messages';
import type { ScoredVolunteer } from '@/app/lib/evaluations/load-scores';
import { href } from '@/lib/app-href';
import { cn } from '@/lib/utils';

const CONFIDENCE = ['solid', 'early', 'interview only', 'attendance only'] as const;
const field = 'h-10 rounded-md border border-white/15 bg-black/40 px-3 text-sm';

function Part({ value }: { value: number | null }) {
  return <td className="px-2 py-2 text-right tabular-nums text-zinc-300">{value ?? '–'}</td>;
}

export default function ScoresPage() {
  const [rows, setRows] = useState<ScoredVolunteer[] | null>(null);
  const [team, setTeam] = useState('');
  const [confidence, setConfidence] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    adminFetch<{ scores: ScoredVolunteer[] }>('/api/admin/scores')
      .then((p) => setRows(p.scores))
      .catch((reason) => toast.error(reason instanceof Error ? reason.message : 'Could not load scores'));
  }, []);

  const teams = useMemo(() => [...new Set((rows ?? []).map((r) => r.team).filter(Boolean))].sort() as string[], [rows]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter(
      (r) =>
        r.score != null &&
        (!team || r.team === team) &&
        (!confidence || r.confidence === confidence) &&
        (!needle || `${r.name} ${r.registrationId}`.toLowerCase().includes(needle)),
    );
  }, [rows, team, confidence, q]);

  return (
    <div className="grid gap-5 p-4 text-white">
      <div>
        <h1 className="text-2xl font-semibold">Volunteer scores</h1>
        <p className="max-w-3xl text-sm text-zinc-400">
          Private to the desk. Each score starts from the interview and shifts toward what people actually did: with n days on duty, the
          event counts n/(n+3) of it (half attendance, half daily ratings). Training is a fixed 10%. Use it to shortlist zone captains and
          reserves, then decide as people. "Early" means fewer than 3 days of evidence; "attendance only" means nobody has rated or interviewed them yet.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input className={cn(field, 'min-w-0 flex-1 sm:max-w-xs')} placeholder="Find by name or ID" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={field} value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team">
          <option value="">All teams</option>
          {teams.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className={field} value={confidence} onChange={(e) => setConfidence(e.target.value)} aria-label="Evidence">
          <option value="">Any evidence</option>
          {CONFIDENCE.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <span className="text-sm text-zinc-400">{rows ? `${shown.length} scored` : 'Loading…'}</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-white/5 text-left text-zinc-400">
            <tr>
              <th className="px-2 py-2 font-medium">#</th>
              <th className="px-2 py-2 font-medium">Volunteer</th>
              <th className="px-2 py-2 font-medium">Team</th>
              <th className="px-2 py-2 text-right font-medium">Score</th>
              <th className="px-2 py-2 font-medium">Evidence</th>
              <th className="px-2 py-2 text-right font-medium">Interview</th>
              <th className="px-2 py-2 text-right font-medium">Attendance</th>
              <th className="px-2 py-2 text-right font-medium">Ratings</th>
              <th className="px-2 py-2 text-right font-medium">Training</th>
              <th className="px-2 py-2 text-right font-medium">Days</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 500).map((r, i) => (
              <tr key={r.id} className="border-t border-white/5">
                <td className="px-2 py-2 tabular-nums text-zinc-400">{i + 1}</td>
                <td className="px-2 py-2">
                  <Link href={href(`/admin/volunteers/${r.id}`)} className="font-medium hover:underline">{r.name}</Link>
                  <span className="block text-xs text-zinc-400">{r.registrationId}</span>
                </td>
                <td className="px-2 py-2 text-zinc-300">{r.team ?? '–'}</td>
                <td className="px-2 py-2 text-right text-base font-semibold tabular-nums">{r.score}</td>
                <td className={cn('px-2 py-2', r.confidence === 'solid' ? 'text-emerald-400' : 'text-[#e7c15a]')}>{r.confidence}</td>
                <Part value={r.parts.interview} />
                <Part value={r.parts.reliability} />
                <Part value={r.parts.rating} />
                <Part value={r.parts.training} />
                <td className="px-2 py-2 text-right tabular-nums text-zinc-300">{r.days}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > 500 ? <p className="text-sm text-zinc-400">Showing the top 500. Filter by team to see more.</p> : null}
    </div>
  );
}
