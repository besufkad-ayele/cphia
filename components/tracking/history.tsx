'use client';
import { useEffect, useState, useContext } from 'react';
import { AlertContext } from '../alerts/indicator';
import { cast } from '@/app/lib/alerts/practice';
import { dateKey, duration } from '@/app/lib/alerts/analytics';
import { clock, type Board, type TrailPoint } from '@/app/lib/tracking/model';
import {
  timingRows,
  responseSummary,
  separated,
  staffingSummary,
  type Timings,
} from '@/app/lib/tracking/history';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function useTiming(sample: boolean) {
  const ctx = useContext(AlertContext);
  const demo = ctx?.demo,
    role = ctx?.role ?? 0;
  const [rows, setRows] = useState<Timings | null>(null);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        if (sample) {
          if (demo) setRows(timingRows(demo(cast[role]).items));
          return;
        }
        const res = await fetch('/api/admin/alerts?shiftTiming=1', {
          cache: 'no-store',
          signal: AbortSignal.timeout(12000),
        });
        const next = res.ok ? (await res.json()).timings : null;
        if (active) setRows(next ?? null);
      } catch {
        if (active) setRows(null);
      }
    }
    void load();
    const interval = setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [sample, demo, role]);
  return rows;
}

export function ResponseTimes({
  rows,
  c,
  now,
}: {
  rows: Timings | null;
  c: Board['history'][number];
  now: number;
}) {
  if (!rows) return <p className="mt-2">Incident timing unavailable for this account.</p>;
  const result = responseSummary(rows, c.team, c.start, c.end, now);
  return (
    <div className="my-3 rounded-xl bg-secondary p-3">
      <b>Team incidents · {result.count}</b>
      {result.count > 0 && (
        <p>
          {result.responded} acknowledged or responded · {result.missed} missed targets · Mean response{' '}
          {duration(result.mean)} · Mean resolution {duration(result.resolution)}
        </p>
      )}
      <small>
        Visible operational reports opened during the shift. Confidential and cancelled reports excluded.
      </small>
    </div>
  );
}

export function StaffingHistory({ data }: { data: Board }) {
  const rows = data.staffing ?? [];
  const [team, choose] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState('');
  const selected = rows.filter(
    (r) => (!team || team === r.team) && (!from || dateKey(r.at) >= from) && (!to || dateKey(r.at) <= to),
  );
  const summary = staffingSummary(selected);
  const input = 'block w-full rounded-lg border bg-background p-2 text-sm';
  return (
    <Card>
      <CardContent className="space-y-4">
        <h3 className="font-semibold">Staffing history</h3>
        <div className="grid gap-3 text-xs sm:grid-cols-3">
          <label>
            Team
            <select className={input} value={team} onChange={(e) => choose(e.target.value)}>
              <option value="">All teams</option>
              {Array.from(new Map(rows.map((r) => [r.team, r.space])), ([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input
              className={input}
              type="date"
              value={from}
              max={to}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              className={input}
              type="date"
              value={to}
              min={from}
              onChange={(e) => end(e.target.value)}
            />
          </label>
        </div>
        {!selected.length ? (
          <p>No observations for this period.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['Mean inside', summary.average?.toFixed(1)],
                ['Mean unverified', summary.unknown?.toFixed(1)],
                ['Below target', summary.measured ? summary.short + ' / ' + summary.measured : 'No target'],
                ['No captain', summary.noCaptain + ' / ' + summary.total],
              ].map(([label, value]) => (
                <div className="rounded-xl bg-secondary p-3" key={label}>
                  <div className="text-xs">{label}</div>
                  <b className="text-lg">{value}</b>
                </div>
              ))}
            </div>
            <p className="text-xs">
              {summary.total} team observations · Five-minute samples in EAT. {summary.covered} met target,{' '}
              {summary.measured - summary.covered - summary.short} need verification. Missing intervals are
              excluded.
            </p>
            {summary.peak && (
              <p className="text-sm">
                Largest confirmed shortage · {summary.peak.space} needed {summary.peak.gap} more at{' '}
                {dateKey(summary.peak.at)} {clock(summary.peak.at)} EAT.
              </p>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-medium">View observations</summary>
              <div className="max-h-64 overflow-auto">
                <table className="w-full whitespace-nowrap text-left text-xs">
                  <thead>
                    <tr>
                      {[
                        'Date · EAT',
                        'Team',
                        'Target',
                        'Inside',
                        'Unverified',
                        'Short',
                        'Extra',
                        'Captain',
                      ].map((k) => (
                        <th className="p-2" key={k}>
                          {k}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selected
                      .slice()
                      .reverse()
                      .map((r) => (
                        <tr className="border-t" key={r.team + r.at}>
                          {[
                            dateKey(r.at) + ' ' + clock(r.at),
                            r.space,
                            r.required ?? '—',
                            r.inside,
                            r.unknown,
                            r.required === undefined ? '—' : r.gap,
                            r.required === undefined ? '—' : r.extra,
                            r.captain ? 'Yes' : 'No',
                          ].map((v, i) => (
                            <td className="p-2" key={i}>
                              {v}
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function Playback({ member }: { member: string }) {
  const [points, set] = useState<TrailPoint[]>([]),
    [index, seek] = useState(0),
    [playing, play] = useState(false),
    [message, say] = useState('');
  useEffect(() => {
    if (!playing) return;
    if (index >= points.length - 1) {
      play(false);
      return;
    }
    const id = setTimeout(() => seek(index + 1), 850);
    return () => clearTimeout(id);
  }, [playing, index, points.length]);
  async function load() {
    say('Loading recorded points…');
    try {
      const res = await fetch('/api/tracking?view=desk&replay=' + encodeURIComponent(member), {
        cache: 'no-store',
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      set(data.points);
      seek(0);
      say(data.points.length ? '' : 'No retained route points for this assignment.');
    } catch {
      say('Playback unavailable. Check your access and retry.');
    }
  }
  if (!points.length)
    return (
      <div className="my-3">
        <Button type="button" variant="outline" onClick={load}>
          Load movement timeline
        </Button>{' '}
        <small role="status">{message}</small>
      </div>
    );
  const origin = points[0];
  const xy = points.map((p) => [
    (p.lng - origin.lng) * 111195 * Math.cos((origin.lat * Math.PI) / 180),
    (origin.lat - p.lat) * 111195,
  ]);
  const xs = xy.map((p) => p[0]),
    ys = xy.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = Math.min(
    320 / Math.max(20, Math.max(...xs) - Math.min(...xs)),
    142 / Math.max(20, Math.max(...ys) - Math.min(...ys)),
  );
  const path = xy.map(([x, y]) => [180 + (x - cx) * k, 90 + (y - cy) * k]);
  const current = points[index];
  return (
    <div className="my-3 space-y-2">
      <div className="flex justify-between">
        <b>Movement timeline</b>
        <button
          className="underline"
          onClick={() => {
            play(false);
            set([]);
          }}
        >
          Close route
        </button>
      </div>
      <svg
        className="w-full rounded-xl bg-secondary"
        viewBox="0 0 360 180"
        role="img"
        aria-label="Recorded positions relative to one another, north up"
      >
        <text x="10" y="18" fontSize="10" fill="currentColor">
          N ↑
        </text>
        <path
          d={path
            .map(([x, y], i) => (!i || separated(points[i - 1], points[i]) ? 'M' : 'L') + x + ',' + y)
            .join(' ')}
          fill="none"
          stroke="#438981"
          strokeWidth={2}
        />
        {path.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="2.5" fill="#548d8a" />
        ))}
        <circle
          cx={path[index][0]}
          cy={path[index][1]}
          r="6"
          fill="#bc6931"
          stroke="#faf7ee"
          strokeWidth={2}
        />
      </svg>
      <div className="flex items-center gap-3">
        <Button
          disabled={points.length === 1}
          onClick={() => {
            if (index === points.length - 1) seek(0);
            play(!playing);
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </Button>
        <input
          aria-label="Recorded position"
          type="range"
          className="min-w-0 flex-1"
          min={0}
          max={points.length - 1}
          value={index}
          onChange={(e) => {
            play(false);
            seek(Number(e.target.value));
          }}
        />
        <span>
          {index + 1}/{points.length}
        </span>
      </div>
      <p>
        {dateKey(current.captured)} {clock(current.captured)} EAT · {current.result} · ±
        {Math.round(current.accuracy)} m
      </p>
      <small>
        Relative GPS positions, one step per reading. Lines stop at sharing breaks and gaps of five minutes or
        more.
      </small>
    </div>
  );
}
