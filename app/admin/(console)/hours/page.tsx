'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/app/lib/admin/messages';

type Row = {
  registrationId: string;
  publicId: string;
  name: string;
  sector: string;
  minutes: number;
  shifts: number;
};

export default function HoursPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminFetch<{ rows: Row[] }>('/api/admin/hours')
      .then((payload) => {
        if (!cancelled) {
          setRows(payload.rows || []);
          setError(null);
        }
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Failed to load hours');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="grid gap-4 p-4 text-white">
      <div>
        <h1 className="text-2xl font-semibold">Hours ledger</h1>
        <p className="text-sm text-zinc-400">Totals after shifts are closed. Close a shift from the shift tools when ready.</p>
      </div>
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="min-w-full text-sm">
          <thead className="bg-white/5 text-left text-zinc-400">
            <tr>
              <th className="px-3 py-2">Volunteer</th>
              <th className="px-3 py-2">ID</th>
              <th className="px-3 py-2">Sector</th>
              <th className="px-3 py-2">Shifts</th>
              <th className="px-3 py-2">Hours</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.registrationId} className="border-t border-white/10">
                <td className="px-3 py-2 font-medium">{row.name}</td>
                <td className="px-3 py-2 font-mono text-xs">{row.publicId}</td>
                <td className="px-3 py-2">{row.sector || '—'}</td>
                <td className="px-3 py-2 tabular-nums">{row.shifts}</td>
                <td className="px-3 py-2 tabular-nums">{(row.minutes / 60).toFixed(1)}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-zinc-500">No closed hours yet.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
