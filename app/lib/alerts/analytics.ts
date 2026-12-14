import { deadline, open, overdue, ref, responseMinutes, type Incident, type Priority } from './model';

const day = 86400000;
const offset = 3 * 3600000;
export const eat = (time: number) => new Date(time + offset).toISOString().slice(0, 16).replace('T', ' ');
export const dateKey = (time: number) => eat(time).slice(0, 10);
export type Filters = {
  from: string;
  to: string;
  event: string;
  space: string;
  category: string;
  priority: string;
  status: string;
};
export function range(now: number, days = 7): Filters {
  return {
    from: dateKey(now - (days - 1) * day),
    to: dateKey(now),
    event: '',
    space: '',
    category: '',
    priority: '',
    status: '',
  };
}
export function duration(seconds: number | null) {
  if (seconds === null) return '—';
  const t = Math.round(seconds);
  if (t < 60) return t + 's';
  if (t >= 3600) return Math.floor(t / 3600) + 'h ' + Math.floor((t % 3600) / 60) + 'm';
  return Math.floor(t / 60) + 'm ' + (t % 60) + 's';
}
function row(i: Incident, now: number) {
  const first = i.timeline.find((e) => e.action === 'Acknowledge' || e.action === 'Respond')?.at ?? i.ack;
  const seconds = (time?: number) => (time === undefined ? null : Math.max(0, (time - i.created) / 1000));
  const response = seconds(first);
  const target = responseMinutes[i.priority] * 60;
  const cancelled = i.status === 'Cancelled';
  const result = cancelled
    ? 'Excluded'
    : response === null
      ? now >= i.created + target * 1000
        ? 'Missed'
        : 'Waiting'
      : response <= target
        ? 'On time'
        : 'Missed';
  const due = deadline(i);
  const late = i.status === 'Submitted' && due !== undefined && now >= due;
  const need = open(i) ? Math.max(0, (i.count ?? 0) - i.assigned) : 0;
  return {
    id: i.id,
    reference: ref(i),
    created: i.created,
    event: i.area.event,
    space: i.area.id,
    area: i.area.name,
    category: i.category,
    priority: i.priority,
    status: i.status,
    response: cancelled ? null : response,
    target,
    result,
    resolution: cancelled ? null : seconds(i.resolved),
    active: open(i),
    late,
    review: overdue(i, now),
    need,
    reopened: i.timeline.some((e) => e.action === 'Issue still exists' || e.action === 'Reopen'),
    override: i.timeline.some((e) => e.action === 'Close with override'),
    handover: i.timeline.some((e) => e.action === 'Hand over'),
  };
}
export type ReportRow = ReturnType<typeof row>;
function median(values: number[]) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  return (v[Math.floor(v.length / 2)] + v[Math.floor((v.length - 1) / 2)]) / 2;
}
export function metrics(rows: ReportRow[]) {
  const ack = rows.flatMap((r) => (r.response === null ? [] : [r.response]));
  const done = rows.flatMap((r) => (r.resolution === null ? [] : [r.resolution]));
  const count = (f: (r: ReportRow) => boolean) => rows.filter(f).length;
  const onTime = count((r) => r.result === 'On time'),
    missed = count((r) => r.result === 'Missed');
  return {
    total: rows.length,
    active: count((r) => r.active),
    critical: count((r) => r.active && r.priority === 'Critical'),
    late: count((r) => r.late),
    pending: count((r) => r.status === 'Resolved'),
    review: count((r) => r.review),
    resolved: done.length,
    closed: count((r) => r.status === 'Closed'),
    cancelled: count((r) => r.status === 'Cancelled'),
    ackCount: ack.length,
    mean: ack.length ? ack.reduce((s, t) => s + t, 0) / ack.length : null,
    median: median(ack),
    resolution: median(done),
    onTime,
    missed,
    rate: onTime + missed ? Math.round((100 * onTime) / (onTime + missed)) : null,
    reopened: count((r) => r.reopened),
    overrides: count((r) => r.override),
    handovers: count((r) => r.handover),
    need: rows.reduce((sum, r) => sum + r.need, 0),
  };
}
function groups(rows: ReportRow[], key: (r: ReportRow) => string, label: (r: ReportRow) => string) {
  const buckets = new Map<string, ReportRow[]>();
  for (const r of rows) {
    const id = key(r);
    if (!buckets.has(id)) buckets.set(id, []);
    buckets.get(id)!.push(r);
  }
  return [...buckets]
    .map(([id, list]) => ({ id, label: label(list[0]), ...metrics(list) }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}
export function analyze(items: Incident[], filters: Filters, now: number) {
  const { from, to, event, space, category, priority, status } = filters;
  const start = Date.parse(from + 'T00:00:00+03:00'),
    end = Date.parse(to + 'T00:00:00+03:00') + day;
  const days = (end - start) / day;
  if (!Number.isInteger(days) || days < 1 || days > 366 || to > dateKey(now)) return null;
  const current: ReportRow[] = [],
    previous: ReportRow[] = [];
  for (const i of items) {
    if (
      i.confidential ||
      i.created > now ||
      i.created >= end ||
      i.created < start - days * day ||
      (event && i.area.event !== event) ||
      (space && i.area.id !== space) ||
      (category && i.category !== category) ||
      (priority && i.priority !== priority) ||
      (status && i.status !== status)
    )
      continue;
    (i.created >= start ? current : previous).push(row(i, now));
  }
  current.sort((a, b) => b.created - a.created);
  const step = days <= 31 ? 1 : days <= 168 ? 7 : 14;
  const trend = Array.from({ length: Math.ceil(days / step) }, (_, n) => {
    const a = start + n * day * step,
      b = Math.min(end, a + day * step);
    return {
      label: dateKey(a),
      until: dateKey(b - 1),
      ...metrics(current.filter((r) => r.created >= a && r.created < b)),
    };
  });
  const operational = current.filter((r) => r.status !== 'Cancelled');
  const recurring = groups(
    operational,
    (r) => JSON.stringify([r.space, r.category]),
    (r) => r.category + ' · ' + r.area,
  ).filter((g) => g.total >= 3);
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    total: operational.filter((r) => new Date(r.created + offset).getUTCHours() === hour).length,
  }));
  return {
    rows: current,
    summary: metrics(current),
    previous: metrics(previous),
    priorStart: dateKey(start - days * day),
    priorEnd: dateKey(start - 1),
    trend,
    hours,
    recurring,
    areas: groups(
      current,
      (r) => r.space,
      (r) => r.area,
    ),
    categories: groups(
      current,
      (r) => r.category,
      (r) => r.category,
    ),
    priorities: groups(
      current,
      (r) => r.priority,
      (r) => r.priority,
    ),
  };
}
export type Analysis = NonNullable<ReturnType<typeof analyze>>;
export function targetLabel(priority: Priority) {
  return responseMinutes[priority] + ' min';
}
