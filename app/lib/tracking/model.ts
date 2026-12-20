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
  /**
   * Indoor allowance in metres. Phone GPS drifts inside halls, so a reading this close
   * outside the edge counts as Uncertain (no escalation) instead of Outside.
   */
  indoor?: number;
  /** Missing on zones saved before review support: those are active boundaries. */
  kind?: 'boundary' | 'sub';
  status?: 'active' | 'inactive' | 'proposed' | 'endorsed' | 'rejected' | 'withdrawn' | 'approved';
  /** Sub-zones sit inside this boundary of the same space. */
  parent?: string;
  /** Sub-zones: the captain ('a:' + admin id) whose volunteers get the posting indicator. */
  captain?: string;
  /** Addis Ababa calendar day a sub-zone applies to. */
  day?: string;
  /** Automatic expiry: the end of that day. */
  expires?: number;
  proposer?: string;
  created?: number;
  closed?: number;
  /** A boundary proposal that would replace this zone's shape, at this version. */
  replaces?: string;
  replacesVersion?: number;
  reviews?: { by: string; at: number; role: 'Supervisor' | 'Admin'; decision: 'endorsed' | 'approved' | 'rejected'; note?: string }[];
};
/** Zone as sent to the desk: the server says what this account may do with it. */
export type BoardZone = Zone & {
  state?: 'active' | 'inactive' | 'proposed' | 'endorsed' | 'rejected' | 'withdrawn' | 'approved' | 'expired';
  step?: 'endorse' | 'approve';
  mine?: boolean;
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
  checkedIn?: number;
  dutyAt?: number;
  stats?: { insideMs: number; readings: number; departures: number; breaks: number; lastInside?: number; movements?: number; lastReading?: number; breakMs?: number };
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
  outsideSince?: number;
  epoch?: string;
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
  breakLimit: 60,
  moving: 30, stationary: 120, stale: 5, grace: 3, captain: 10, supervisor: 20,
};
export type Settings = typeof defaults;
export type Row = Member & {
  monitor?: string;
  last?: Check;
  pending?: Check;
  status: string;
  next?: number;
  consent?: boolean;
  stream?: boolean;
  background?: boolean;
  /** Captain view only: inside the space but outside the captain's sub-zones. */
  posting?: 'Off posting';
  /** Supervisor view only: the volunteer's assigned captain. */
  captain?: string;
};
export type TrailPoint = Fix & {member:string; received?:number; segment:number; result:Result};
export type StaffingSample = {at:number; team:string; space:string; required?:number; inside:number; unknown:number; gap:number; extra:number; captain:boolean; venue:string};
export type Board = {
  staffing?: StaffingSample[];
  targets?: Record<string, number>;
  alerts?: number;
  assistance?: number;
  self?: string;
  scoped?: boolean;
  lead?: 'captain' | 'supervisor';
  seen?: string[];
  presets?: Record<string, string>[];
  rows: Row[];
  zones: BoardZone[];
  zoneChanges?: ZoneChange[];
  /** Kind of zone this account may propose, if any. */
  propose?: 'boundary' | 'sub' | null;
  /** Proposals waiting for this account's decision. */
  zoneReviews?: number;
  history: (Check & {
    stats?: Member['stats'];
    team: string; start:number; end:number;
    ended?: boolean;
    checkedIn?: number;
    stopped?: number;
    review?: string;
    name: string;
    space: string;
    role: Role;
    code: string;
    shift: string;
  })[];
  settings: Settings;
  mobileEnabled?: boolean;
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
  // Just outside an indoor zone, within its allowance: not proof of leaving.
  const nearIndoor = d > 0 && zones.some((z) => (z.indoor ?? 0) > 0 && signedDistance(f, z) <= (z.indoor ?? 0));
  return {
    result: Math.abs(d) <= f.accuracy || nearIndoor ? 'Uncertain' : d > 0 ? 'Outside' : 'Inside',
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
  'Checking boundary': '#ca8a04', 'Captain review': '#dc2626', 'Supervisor review': '#be123c',
  Stale: '#64748b', 'Authorized movement': '#2563eb', Reassigned: '#2563eb', Break: '#8054a4',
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
    r.monitor === 'Break overdue' ||
    ['Outside', 'Captain review', 'Supervisor review'].includes(r.monitor ?? '') ||
    (r.monitor === 'Stale' && !!r.stream) ||
    !!r.pending?.inPerson ||
    ['Missed', 'Escalated', 'Outside', 'Uncertain', 'Denied', 'Unavailable'].includes(r.status)
  );
}
export function alertKey(r: Row) {
  return [r.id, r.pending?.id || r.last?.outsideSince || r.last?.id, r.status, r.monitor, r.pending?.inPerson ? 'help' : ''].join('|');
}
export function rehearsalTeam(rows: Row[], me: Row) {
  return me.role === 'Volunteer'
    ? []
    : rows.filter(
        (r) => r.person !== me.person && visibleTo(r, me.person, [me.team], me.role === 'Zone captain'),
      );
}
