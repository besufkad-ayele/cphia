import { signedDistance, type Point, type Zone } from './model';
import { validPolygon } from './geometry';

// Zone lifecycle, review and geometry rules shared by the tracking API and the desk.
// Every rule here is enforced on the server. The desk only uses them for previews.

/** 'approved' closes a proposal whose shape was applied to the zone it replaces. */
export type ZoneStatus = NonNullable<Zone['status']>;
export type ZoneState = ZoneStatus | 'expired';
export type ZoneKind = 'boundary' | 'sub';
export type ZoneReview = {
  by: string;
  at: number;
  role: 'Supervisor' | 'Admin';
  decision: 'endorsed' | 'approved' | 'rejected';
  note?: string;
};
export type ZoneActor = {
  person: string;
  teams: string[] | null;
  captain: boolean;
  manage: boolean;
};

export const day = 86400000;
const addis = 3 * 3600000;
/** Rejected, withdrawn and expired entries stay visible to their proposer for a week. */
export const keepClosed = 7 * day;
/** Prevents one account from flooding a reviewer queue. */
export const pendingLimit = 20;
/** Sub-zones can be planned up to a month ahead. */
export const planAhead = 30;

const closedStates: ZoneState[] = ['rejected', 'withdrawn', 'expired', 'approved'];
export const closed = (z: Zone, now: number) => closedStates.includes(zoneState(z, now));
export const kindOf = (z: Zone): ZoneKind => z.kind ?? 'boundary';

/** Addis Ababa calendar day (YYYY-MM-DD) for a timestamp. */
export function eventDay(t: number) {
  return new Date(t + addis).toISOString().slice(0, 10);
}
/** First millisecond after the given Addis Ababa calendar day. */
export function endOfDay(date: string) {
  return Date.parse(date + 'T00:00:00+03:00') + day;
}
export function validDay(date: string, now: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00+03:00'))) return false;
  if (eventDay(Date.parse(date + 'T12:00:00+03:00')) !== date) return false;
  const end = endOfDay(date);
  return end > now && end <= endOfDay(eventDay(now)) + planAhead * day;
}

/** Status after automatic expiry. Expiry is computed, so reading never writes. */
export function zoneState(z: Zone, now: number): ZoneState {
  const status = z.status ?? 'active';
  if (z.expires !== undefined && now >= z.expires && ['active', 'proposed', 'endorsed'].includes(status))
    return 'expired';
  return status;
}
export const pending = (z: Zone, now: number) => ['proposed', 'endorsed'].includes(zoneState(z, now));
export const live = (z: Zone, now: number) => zoneState(z, now) === 'active';

/** Boundaries used for Inside and Outside verdicts. Sub-zones and proposals never count. */
export function checkZones(zones: Zone[], team: string, now: number) {
  return zones.filter((z) => z.team === team && kindOf(z) === 'boundary' && live(z, now));
}
/** Sub-zones that apply to a captain today, under a parent that is still active. */
export function postings(zones: Zone[], team: string, captain: string, now: number) {
  const parents = new Set(checkZones(zones, team, now).map((z) => z.id));
  return zones.filter(
    (z) => z.team === team && kindOf(z) === 'sub' && z.captain === captain && live(z, now) && !!z.parent && parents.has(z.parent),
  );
}
/** Inside the space but outside every one of the captain's sub-zones. Indicator only. */
export function offPosting(fix: Point, zones: Zone[], team: string, captain: string, now: number) {
  const mine = postings(zones, team, captain, now);
  if (!mine.length) return false;
  const inside = (z: Zone) => signedDistance(fix, z) <= 0;
  return checkZones(zones, team, now).some(inside) && !mine.some(inside);
}

// ---- Geometry ----

/** Circles become 48-sided polygons for containment and overlap tests (≤0.3% radius error). */
function outline(z: Zone): Point[] {
  if (z.points.length !== 1) return z.points;
  const c = z.points[0],
    k = Math.cos((c.lat * Math.PI) / 180);
  return Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return {
      lat: c.lat + (z.radius * Math.sin(a)) / 111195,
      lng: c.lng + (z.radius * Math.cos(a)) / (111195 * k),
    };
  });
}
function crosses(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) => (q.lng - p.lng) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lng - p.lng);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
function edgesCross(p: Point[], q: Point[]) {
  for (let i = 0; i < p.length; i++)
    for (let j = 0; j < q.length; j++)
      if (crosses(p[i], p[(i + 1) % p.length], q[j], q[(j + 1) % q.length])) return true;
  return false;
}
export function validShape(z: Pick<Zone, 'points' | 'radius'>) {
  return z.points.length === 1
    ? z.radius >= 10 && z.radius <= 20000
    : validPolygon({ ...z, id: '', team: '', name: '' } as Zone);
}
/** The whole child shape lies inside the parent, with a 1 m tolerance for rounding. */
export function within(child: Zone, parent: Zone) {
  if (child.points.length === 1 && parent.points.length === 1)
    return -signedDistance(child.points[0], parent) + 1 >= child.radius;
  if (child.points.length === 1 && signedDistance(child.points[0], parent) > -child.radius + 1) return false;
  const shape = outline(child);
  if (shape.some((p) => signedDistance(p, parent) > 1)) return false;
  return parent.points.length === 1 || !edgesCross(shape, parent.points);
}
export function overlaps(a: Zone, b: Zone) {
  if (a.points.length === 1 && b.points.length === 1)
    return signedDistance(a.points[0], b) < a.radius;
  const p = outline(a),
    q = outline(b);
  return p.some((x) => signedDistance(x, b) < 0) || q.some((x) => signedDistance(x, a) < 0) || edgesCross(p, q);
}
/** Zones of the same kind and space that a draft would overlap. Warnings, never a block. */
export function overlapWarnings(draft: Zone, zones: Zone[], now: number) {
  return zones.filter(
    (z) =>
      z.id !== draft.id &&
      z.id !== draft.replaces &&
      z.team === draft.team &&
      kindOf(z) === kindOf(draft) &&
      (live(z, now) || pending(z, now)) &&
      (kindOf(draft) === 'boundary' || z.parent === draft.parent) &&
      overlaps(draft, z),
  );
}

// ---- Permissions ----

/** Supervisors propose boundaries. Captains propose sub-zones. Admins create directly. */
export function proposalKind(actor: ZoneActor): ZoneKind | null {
  if (actor.manage || !actor.teams) return null;
  return actor.captain ? 'sub' : 'boundary';
}
export type ReviewStep = 'endorse' | 'approve';
/**
 * Captain sub-zones: supervisor endorses, then an admin approves.
 * Supervisor boundaries: an admin approves. Admins may decide at any step.
 */
export function reviewStep(actor: ZoneActor, z: Zone, now: number): ReviewStep | null {
  const state = zoneState(z, now);
  if (state !== 'proposed' && state !== 'endorsed') return null;
  if (z.proposer === actor.person) return null;
  if (actor.manage && actor.teams === null) return 'approve';
  if (
    kindOf(z) === 'sub' &&
    state === 'proposed' &&
    !actor.captain &&
    !actor.manage &&
    !!actor.teams?.includes(z.team)
  )
    return 'endorse';
  return null;
}
/** Which zones an account may see. Captains never see other captains' sub-zones or proposals. */
export function visibleZone(actor: ZoneActor, z: Zone, now: number) {
  if (actor.teams !== null && !actor.teams.includes(z.team)) return false;
  if (actor.manage || actor.teams === null) return true;
  const state = zoneState(z, now);
  if (z.proposer === actor.person) return closedRecently(z, now);
  if (kindOf(z) === 'boundary') return state === 'active' || (!actor.captain && pending(z, now));
  if (actor.captain) return z.captain === actor.person && (state === 'active' || closedRecently(z, now));
  return state === 'active' || pending(z, now);
}
function closedAt(z: Zone) {
  return Math.max(z.created ?? 0, ...(z.reviews ?? []).map((r) => r.at), z.closed ?? 0, z.expires ?? 0);
}
function closedRecently(z: Zone, now: number) {
  const state = zoneState(z, now);
  if (!closedStates.includes(state)) return true;
  return now - closedAt(z) < keepClosed;
}
/** Closed entries older than a week are removed from the live store. History keeps them. */
export function staleZones(zones: Zone[], now: number) {
  return zones.filter((z) => closedStates.includes(zoneState(z, now)) && !closedRecently(z, now));
}
/** Count of proposals waiting for this account's decision. */
export function reviewQueue(actor: ZoneActor, zones: Zone[], now: number) {
  return zones.filter((z) => reviewStep(actor, z, now) !== null);
}
