export type Point = { lat: number; lng: number };
export type Fix = Point & { accuracy: number; captured: number };
export type ZoneChange = { actor: string; at: number; action: string; before?: Zone; after?: Zone };
export type Zone = {
  color?: string;
  locked?: boolean;
  version?: number;
  id: string;
  team: string;
  name: string;
  points: Point[];
  radius: number;
};
export type Role = 'Volunteer' | 'Zone captain' | 'Supervisor';
export type Duty = 'On duty' | 'Break' | 'Authorized movement' | 'Reassigned' | 'Checked out';
export type Member = {
  id: string;
  person: string;
  name: string;
  code: string;
  role: Role;
  team: string;
  space: string;
  sector: string;
  shift: string;
  venue: string;
  start: number;
  end: number;
  duty: Duty;
};
export type Result =
  | 'Verified in person'
  | 'Inside'
  | 'Outside'
  | 'Uncertain'
  | 'No boundary'
  | 'Denied'
  | 'Unavailable'
  | 'Pending'
  | 'Excused';
export type Check = {
  id: string;
  member: string;
  due: number;
  kind: 'Initial' | 'Scheduled' | 'Manual' | 'Foreground';
  result: Result;
  fix?: Fix;
  received?: number;
  accuracy?: number;
  distance?: number;
  delayed?: boolean;
  inPerson?: boolean;
  raisedAt?: number;
  flag: number;
  escalate: number;
  reminders: number[];
};
export const defaults = {
  interval: 120,
  first: 5,
  second: 10,
  deadline: 20,
  escalation: 30,
  accuracy: 100,
  retention: 30,
};
export type Settings = typeof defaults;
export type Row = Member & {
  last?: Check;
  pending?: Check;
  status: string;
  next?: number;
  consent?: boolean;
  stream?: boolean;
};
export type Board = {
  alerts?: number;
  assistance?: number;
  self?: string;
  scoped?: boolean;
  seen?: string[];
  presets?: Record<string, string>[];
  rows: Row[];
  zones: Zone[];
  zoneChanges?: ZoneChange[];
  history: (Check & {
    review?: string;
    name: string;
    space: string;
    role: Role;
    code: string;
    shift: string;
  })[];
  settings: Settings;
  sample: boolean;
  manage: boolean;
  exportable: boolean;
  request: boolean;
  now: number;
  telegram?: string;
  pushKey?: string;
  linked?: boolean;
};
export const minute = 60000;
export function shiftTime(day: string, start: string, end: string) {
  const local = (s: string) => Date.parse(day + 'T' + s.slice(0, 8) + '+03:00');
  const a = local(start),
    b = local(end);
  return { start: a, end: b + (b < a ? 86400000 : 0) };
}
export function nextDue(m: Member, now: number, interval: number) {
  const step = interval * minute,
    time = m.start + (Math.floor((now - m.start) / step) + 1) * step;
  return time < m.end ? time : undefined;
}
export function complete(c: Check) {
  return ['Verified in person', 'Inside', 'Outside', 'No boundary', 'Excused'].includes(c.result);
}
export function state(c: Check, now: number) {
  if (complete(c)) return c.result;
  if (c.raisedAt || now >= c.escalate) return 'Escalated';
  if (now >= c.flag) return 'Missed';
  return c.result;
}
export function makeCheck(member: string, kind: Check['kind'], due: number, s: Settings): Check {
  return {
    id: [member, kind, due].join(':'),
    member,
    kind,
    due,
    result: 'Pending',
    flag: due + s.deadline * minute,
    escalate: due + s.escalation * minute,
    reminders: [due + s.first * minute, due + s.second * minute],
  };
}
// Signed shortest distance to a venue boundary in metres. Negative is inside.
// Local tangent plane for small event sites, including polygon edges.
export function signedDistance(p: Point, z: Zone) {
  const v = z.points.map((q) => [
    (q.lng - p.lng) * 111195 * Math.cos((p.lat * Math.PI) / 180),
    (q.lat - p.lat) * 111195,
  ]);
  if (v.length === 1) return Math.hypot(...v[0]) - z.radius;
  let inside = false,
    min = Infinity;
  for (let i = 0; i < v.length; i++) {
    const [x, y] = v[i],
      [u, w] = v[(i + 1) % v.length],
      dx = u - x,
      dy = w - y;
    if (y > 0 !== w > 0 && x - (y * dx) / dy > 0) inside = !inside;
    const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
    min = Math.min(min, Math.hypot(x + t * dx, y + t * dy));
  }
  return inside ? -min : min;
}
export function evaluate(f: Fix, zones: Zone[], limit: number): Pick<Check, 'result' | 'distance'> {
  if (f.accuracy > limit) return { result: 'Uncertain' };
  if (!zones.length) return { result: 'No boundary' };
  const d = Math.min(...zones.map((z) => signedDistance(f, z)));
  return {
    result: Math.abs(d) <= f.accuracy ? 'Uncertain' : d > 0 ? 'Outside' : 'Inside',
    distance: Math.round(d),
  };
}
export function visibleTo(m: Member, person: string, teams: string[] | null, captain: boolean) {
  return (
    teams === null ||
    m.person === person ||
    (teams.includes(m.team) && (m.role === 'Volunteer' || (!captain && m.role === 'Zone captain')))
  );
}
export const colors: Record<string, string> = {
  'Verified in person': '#059669',
  Inside: '#16a34a',
  Outside: '#dc2626',
  Pending: '#ca8a04',
  Missed: '#ea580c',
  Escalated: '#be123c',
  'No boundary': '#2563eb',
  Uncertain: '#7c3aed',
};
export const clock = (t: number) =>
  new Date(t).toLocaleTimeString('en-GB', {
    timeZone: 'Africa/Addis_Ababa',
    hour: '2-digit',
    minute: '2-digit',
  });

export function canRequest(r: Row, now: number) {
  return (
    r.end > now &&
    r.duty !== 'Break' &&
    r.duty !== 'Checked out' &&
    r.consent !== false &&
    (!r.pending ||
      (r.pending.escalate <= now && (r.pending.kind !== 'Manual' || now - r.pending.due >= 5 * minute)))
  );
}
export function phase(c: Check, now: number) {
  return c.raisedAt || now >= c.escalate
    ? 4
    : now >= c.flag
      ? 3
      : now >= c.reminders[1]
        ? 2
        : now >= c.reminders[0]
          ? 1
          : 0;
}
export const alertText = [
  'Please confirm your location for your shift.',
  'Reminder: your location check is pending.',
  'Final reminder: please confirm your location.',
  'Your location check was missed. Please respond or contact your lead.',
  'A team location check needs review. Open Live floor.',
];
export const assistanceText = 'A team member requested an in-person location check. Open Live floor.';

export function needsAttention(r: Row) {
  return (
    !!r.pending?.inPerson ||
    ['Missed', 'Escalated', 'Outside', 'Uncertain', 'Denied', 'Unavailable'].includes(r.status)
  );
}
export function alertKey(r: Row) {
  return [r.id, r.pending?.id || r.last?.id, r.status, r.pending?.inPerson ? 'help' : ''].join('|');
}
export function rehearsalTeam(rows: Row[], me: Row) {
  return me.role === 'Volunteer'
    ? []
    : rows.filter(
        (r) => r.person !== me.person && visibleTo(r, me.person, [me.team], me.role === 'Zone captain'),
      );
}
