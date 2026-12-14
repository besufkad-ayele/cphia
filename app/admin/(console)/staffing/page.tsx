'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/app/lib/admin/messages';

type Row = { sector: string; demand: number; present: number; gap: number; approvedPool: number; trainingPending: number | null };

export default function StaffingPage() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const payload = await adminFetch<{ rows: Row[] }>(`/api/admin/staffing?date=${date}`);
        if (!cancelled) {
          setRows(payload.rows || []);
          setError(null);
        }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Failed to load staffing');
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [date]);

  return (
    <div className="grid gap-4 p-4 text-white">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Sector staffing</h1>
          <p className="text-sm text-zinc-400">Demand from shift capacity versus present volunteers.</p>
        </div>
        <input
          type="date"
          className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </div>
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="min-w-full text-sm">
          <thead className="bg-white/5 text-left text-zinc-400">
            <tr>
              <th className="px-3 py-2">Sector</th>
              <th className="px-3 py-2">Demand</th>
              <th className="px-3 py-2">Present</th>
              <th className="px-3 py-2">Gap</th>
              <th className="px-3 py-2">Approved pool</th>
              <th className="px-3 py-2" title="Volunteers with unfinished mandatory courses in events scheduled on this date">Training pending</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.sector} className="border-t border-white/10">
                <td className="px-3 py-2 font-medium">{row.sector}</td>
                <td className="px-3 py-2 tabular-nums">{row.demand}</td>
                <td className="px-3 py-2 tabular-nums">{row.present}</td>
                <td className={`px-3 py-2 tabular-nums ${row.gap > 0 ? 'text-amber-300' : ''}`}>{row.gap}</td>
                <td className="px-3 py-2 tabular-nums">{row.approvedPool}</td>
                <td className="px-3 py-2 tabular-nums">{row.trainingPending ?? '—'}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-zinc-500">No sector demand for this date.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
