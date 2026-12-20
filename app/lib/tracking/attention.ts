import { minute, phase, type Row } from './model';

// Who needs attention first. Display only: verdicts, deadlines and escalation stay on the server.
export type Need = { rank: number; label: string; tone: 'red' | 'amber' | 'grey' | 'green' };

const mins = (from: number, now: number) => Math.max(0, Math.round((now - from) / minute)) + ' min';

export function need(r: Row, now: number): Need {
  const c = r.pending;
  const fix = r.last?.fix;
  if (['Outside', 'Captain review', 'Supervisor review'].includes(r.monitor || ''))
    return { rank: 0, label: 'Outside · ' + mins(r.last?.outsideSince ?? fix?.captured ?? now, now), tone: 'red' };
  if (c && phase(c, now) >= 3) return { rank: 1, label: 'No answer · ' + mins(c.due, now), tone: 'red' };
  if (r.monitor === 'Stale' && fix) return { rank: 2, label: 'Last seen ' + mins(fix.captured, now), tone: 'amber' };
  if (c || r.monitor === 'Checking boundary') return { rank: 3, label: c ? 'Check open' : 'Checking', tone: 'amber' };
  if (r.duty === 'Break') return { rank: 5, label: 'On break', tone: 'grey' };
  if (!fix) return { rank: 4, label: 'No location yet', tone: 'grey' };
  if (r.posting) return { rank: 6, label: 'Off posting', tone: 'amber' };
  return { rank: 7, label: r.status === 'Inside' ? 'Inside' : r.status, tone: r.status === 'Inside' ? 'green' : 'grey' };
}

/** Volunteers sorted by need, most urgent first, then by name. */
export function byNeed(rows: Row[], now: number) {
  return rows
    .filter((r) => r.role === 'Volunteer' && r.duty !== 'Checked out')
    .map((r) => ({ r, n: need(r, now) }))
    .sort((a, b) => a.n.rank - b.n.rank || a.r.name.localeCompare(b.r.name));
}

export type Tally = { total: number; ok: number; outside: number; noAnswer: number; stale: number; unknown: number; escalated: number };
export function tally(rows: Row[], now: number): Tally {
  const t: Tally = { total: 0, ok: 0, outside: 0, noAnswer: 0, stale: 0, unknown: 0, escalated: 0 };
  for (const { r, n } of byNeed(rows, now)) {
    t.total++;
    if (n.rank === 0) t.outside++;
    else if (n.rank === 1) t.noAnswer++;
    else if (n.rank === 2) t.stale++;
    else if (n.rank >= 6) t.ok++;
    else t.unknown++;
    if (r.monitor === 'Supervisor review' || (r.pending && phase(r.pending, now) >= 4)) t.escalated++;
  }
  return t;
}

/** Supervisor view: one group per captain, people without a captain last. */
export function byCaptain(rows: Row[], now: number) {
  const groups = new Map<string, Row[]>();
  for (const { r } of byNeed(rows, now)) {
    const key = r.captain || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  return [...groups]
    .map(([captain, people]) => ({ captain, people, t: tally(people, now) }))
    .sort(
      (a, b) =>
        Number(!a.captain) - Number(!b.captain) ||
        b.t.escalated - a.t.escalated ||
        b.t.outside + b.t.noAnswer - (a.t.outside + a.t.noAnswer) ||
        a.captain.localeCompare(b.captain),
    );
}

/** Seconds between the phone taking a reading and the server receiving it, for fresh readings. */
export function medianDelay(rows: Row[], now: number, staleMinutes: number) {
  const delays = rows
    .map((r) => r.last)
    .filter((c) => c?.fix && c.received && now - c.fix.captured < staleMinutes * minute)
    .map((c) => Math.max(0, (c!.received! - c!.fix!.captured) / 1000))
    .sort((a, b) => a - b);
  if (!delays.length) return null;
  const mid = Math.floor(delays.length / 2);
  return delays.length % 2 ? delays[mid] : (delays[mid - 1] + delays[mid]) / 2;
}

export const presets = {
  Standard: { interval: 120, first: 5, second: 10, deadline: 20, escalation: 30 },
  'Crowd peak': { interval: 30, first: 3, second: 6, deadline: 10, escalation: 15 },
  'Quiet hours': { interval: 240, first: 10, second: 20, deadline: 30, escalation: 45 },
} as const;
