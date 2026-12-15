import { minute, type TrailPoint, type StaffingSample } from './model';
import type { Incident } from '../alerts/model';
import { responseMinutes } from '../alerts/model';

export function timingRows(items: Incident[]) {
  return items
    .filter((i) => !i.confidential && i.status !== 'Cancelled')
    .map((i) => {
      const first = i.timeline.find((e) => e.action === 'Acknowledge' || e.action === 'Respond')?.at ?? i.ack;
      return {
        team: i.area.id,
        created: i.created,
        seconds: first == null ? null : Math.max(0, (first - i.created) / 1000),
        target: responseMinutes[i.priority] * 60,
        resolution: i.resolved == null ? null : Math.max(0, (i.resolved - i.created) / 1000),
      };
    });
}
export type Timings = ReturnType<typeof timingRows>;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export function responseSummary(rows: Timings, team: string, start: number, end: number, now: number) {
  const selected = rows.filter(
    (r) => r.team === team && r.created >= start && r.created < end && r.created <= now,
  );
  const responded = selected.flatMap((r) => (r.seconds === null ? [] : [r.seconds]));
  return {
    count: selected.length,
    responded: responded.length,
    mean: mean(responded),
    missed: selected.filter((r) =>
      r.seconds === null ? now >= r.created + r.target * 1000 : r.seconds > r.target,
    ).length,
    resolution: mean(selected.flatMap((r) => (r.resolution === null ? [] : [r.resolution]))),
  };
}
export function staffingSummary(rows: StaffingSample[]) {
  const measured = rows.filter((r) => r.required !== undefined);
  const shortages = measured.filter((r) => r.gap > 0);
  return {
    total: rows.length,
    measured: measured.length,
    short: shortages.length,
    covered: measured.filter((r) => r.inside >= r.required!).length,
    noCaptain: rows.filter((r) => !r.captain).length,
    peak: shortages.reduce<StaffingSample | undefined>((a, r) => (!a || a.gap < r.gap ? r : a), undefined),
    average: mean(rows.map((r) => r.inside)),
    unknown: mean(rows.map((r) => r.unknown)),
  };
}
export function separated(a: TrailPoint, b: TrailPoint) {
  return a.segment !== b.segment || b.captured - a.captured >= 5 * minute;
}
