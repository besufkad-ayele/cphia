import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { zoneColor } from './geometry';
import type { Zone, ZoneChange } from './model';
import type { TrackingStore } from './store';
import {
  closed,
  endOfDay,
  eventDay,
  kindOf,
  live,
  overlapWarnings,
  pending,
  pendingLimit,
  proposalKind,
  reviewStep,
  staleZones,
  validDay,
  validShape,
  within,
  zoneState,
  type ZoneActor,
} from './zones';

export const zoneActions = ['zone', 'deleteZone', 'lockZone', 'zoneActive', 'proposeZone', 'withdrawZone', 'reviewZone'];

/** Who should hear about a change. Resolved to people and delivered after the commit. */
export type ZoneNotice =
  | { to: 'admins'; id: string; text: string }
  | { to: 'supervisors'; team: string; id: string; text: string }
  | { to: 'person'; person: string; id: string; text: string };
export type ZoneResult = { status: number; body: Record<string, unknown>; notices: ZoneNotice[] };

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const shape = z.object({
  id: z.string().max(128).optional(),
  version: z.number().int().nonnegative().default(0),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  name: z.string().trim().min(1).max(64),
  team: z.string().min(1).max(128),
  points: z.array(point).max(100).refine((p) => p.length === 1 || p.length >= 3),
  radius: z.number().min(10).max(20000),
  indoor: z.number().int().min(0).max(150).optional(),
});
const proposal = shape.extend({
  parent: z.string().min(1).max(128).optional(),
  day: z.string().max(10).optional(),
  replaces: z.string().min(1).max(128).optional(),
});
const note = z.string().trim().max(300).optional();
const ref = z.object({ zoneId: z.string().min(1).max(128), version: z.number().int().nonnegative() });

const done = (message: string, notices: ZoneNotice[] = [], extra: { id?: string; warnings?: string[] } = {}): ZoneResult => ({
  status: 200,
  body: { ok: true, message: [message, ...(extra.warnings ?? [])].join('. ').replace(/\.\./g, '.') + (extra.warnings?.length ? '.' : ''), ...extra },
  notices,
});
const fail = (status: number, message: string): ZoneResult => ({ status, body: { message }, notices: [] });
const notify = {
  review: 'A zone proposal needs your review. Open Live tracking.',
  decided: 'A decision was made on your zone proposal. Open Live tracking.',
};

/**
 * Every zone write goes through here. The caller has already resolved the account and the
 * active operational spaces, and commits the store. Notices are sent only after the commit.
 */
export function zoneAction(
  store: TrackingStore,
  who: ZoneActor,
  action: string,
  body: Record<string, unknown>,
  now: number,
  spaces: Set<string>,
): ZoneResult {
  const result = decide(store, who, action, body, now, spaces);
  // Closed entries older than a week leave the live store. The history table keeps them.
  if (result.status === 200) for (const old of staleZones(store.all<Zone>('zone'), now)) store.remove('zone', old.id);
  return result;
}

function decide(
  store: TrackingStore,
  who: ZoneActor,
  action: string,
  body: Record<string, unknown>,
  now: number,
  spaces: Set<string>,
): ZoneResult {
  const zones = store.all<Zone>('zone');
  const byId = new Map(zones.map((x) => [x.id, x]));
  const record = (verb: string, before?: Zone, after?: Zone) => {
    const change: ZoneChange = { actor: who.person, at: now, action: verb, before, after };
    if (after) store.put('zone', after.id, after);
    else if (before) store.remove('zone', before.id);
    store.put('zoneChange', randomUUID(), change);
    store.audit(who.person, 'zone:' + verb.toLowerCase(), (after ?? before)!.id);
  };
  const current = (): Zone | ZoneResult => {
    const { zoneId, version } = ref.parse(body);
    const before = byId.get(zoneId);
    if (!before || (who.teams && !who.teams.includes(before.team))) return fail(404, 'Zone not found.');
    if ((before.version ?? 0) !== version)
      return fail(409, 'This zone changed. Cancel and reopen it to get the latest version.');
    return before;
  };
  const isResult = (x: Zone | ZoneResult): x is ZoneResult => 'status' in x && 'notices' in x;
  const children = (parent: Zone) =>
    zones.filter((x) => x.parent === parent.id && (live(x, now) || pending(x, now) || zoneState(x, now) === 'inactive'));
  const names = (list: Zone[]) => list.map((x) => x.name);

  // ---- Admins: direct management of active and inactive zones ----
  if (['zone', 'deleteZone', 'lockZone', 'zoneActive'].includes(action)) {
    if (!who.manage) return fail(403, 'Zone management permission required.');
    if (action === 'zone') {
      const draft = shape.parse(body.zone);
      const before = draft.id ? byId.get(draft.id) : undefined;
      if (draft.id && (!before || (before.version ?? 0) !== draft.version))
        return fail(409, 'This zone changed. Cancel and reopen it to get the latest version.');
      if (before?.locked) return fail(409, 'Unlock this zone before changing it.');
      if (before && (pending(before, now) || closed(before, now)))
        return fail(409, 'Approve or reject this proposal instead of editing it.');
      if ((!before || before.team !== draft.team) && !spaces.has(draft.team))
        return fail(400, 'Choose an active operational space.');
      if (before && before.team !== draft.team && children(before).length)
        return fail(409, 'Move or remove its sub-zones before moving this zone to another space.');
      if (!validShape(draft)) return fail(400, 'Use distinct corners without crossing edges.');
      const id = before?.id ?? randomUUID();
      const after: Zone = {
        ...(before ?? { kind: 'boundary', status: 'active', created: now, proposer: who.person }),
        name: draft.name,
        team: draft.team,
        points: draft.points,
        radius: draft.radius,
        color: draft.color,
        indoor: draft.indoor || undefined,
        id,
        version: (before?.version ?? 0) + 1,
        locked: false,
      };
      after.color = zoneColor(after);
      if (kindOf(after) === 'sub') {
        const parent = after.parent ? byId.get(after.parent) : undefined;
        if (!parent || !within(after, parent)) return fail(400, 'Keep the sub-zone inside its parent zone.');
      }
      const outside = kindOf(after) === 'boundary' ? children(after).filter((c) => !within(c, after)) : [];
      record(before ? 'Edited' : 'Created', before, after);
      return done((before ? 'Edited' : 'Created') + ' zone · ' + after.name, [], {
        warnings: [
          ...names(overlapWarnings(after, zones, now)).map((n) => 'Overlaps ' + n),
          ...names(outside).map((n) => 'Sub-zone ' + n + ' is now partly outside this zone'),
        ],
      });
    }
    const before = current();
    if (isResult(before)) return before;
    if (action === 'lockZone') {
      const locked = z.boolean().parse(body.locked);
      record(locked ? 'Locked' : 'Unlocked', before, { ...before, locked, version: (before.version ?? 0) + 1 });
      return done((locked ? 'Locked' : 'Unlocked') + ' zone · ' + before.name);
    }
    if (before.locked) return fail(409, 'Unlock this zone before changing it.');
    if (pending(before, now)) return fail(409, 'Approve or reject this proposal instead.');
    if (action === 'deleteZone') {
      if (children(before).length) return fail(409, 'Remove or deactivate its sub-zones first.');
      record('Removed', before);
      return done('Removed zone · ' + before.name);
    }
    const active = z.boolean().parse(body.active);
    const state = zoneState(before, now);
    if (state !== 'active' && state !== 'inactive') return fail(409, 'Only current zones can be switched on or off.');
    if (active && kindOf(before) === 'sub') {
      const parent = before.parent ? byId.get(before.parent) : undefined;
      if (!parent || !live(parent, now)) return fail(409, 'Activate its parent zone first.');
    }
    record(active ? 'Activated' : 'Deactivated', before, {
      ...before,
      status: active ? 'active' : 'inactive',
      version: (before.version ?? 0) + 1,
    });
    return done((active ? 'Activated' : 'Deactivated') + ' zone · ' + before.name);
  }

  // ---- Leadership: proposals ----
  if (action === 'proposeZone') {
    const kind = proposalKind(who);
    if (!kind) return fail(403, 'Zone proposals are for supervisors and zone captains.');
    const draft = proposal.parse(body.zone);
    if (!who.teams!.includes(draft.team) || !spaces.has(draft.team))
      return fail(403, 'You can only propose zones for your assigned operational spaces.');
    if (!validShape(draft)) return fail(400, 'Use distinct corners without crossing edges.');
    if (zones.filter((x) => x.proposer === who.person && pending(x, now)).length >= pendingLimit)
      return fail(429, 'You have too many proposals waiting. Withdraw some or wait for decisions.');
    const zone: Zone = {
      id: randomUUID(),
      kind,
      status: 'proposed',
      name: draft.name,
      team: draft.team,
      points: draft.points,
      radius: draft.radius,
      color: draft.color,
      indoor: draft.indoor || undefined,
      proposer: who.person,
      created: now,
      version: 1,
      reviews: [],
    };
    if (kind === 'sub') {
      const parent = draft.parent ? byId.get(draft.parent) : undefined;
      if (!parent || parent.team !== draft.team || kindOf(parent) !== 'boundary' || !live(parent, now))
        return fail(400, 'Choose an active zone of this space as the parent.');
      if (!within(zone, parent)) return fail(400, 'Keep the sub-zone inside its parent zone.');
      const date = draft.day ?? eventDay(now);
      if (!validDay(date, now)) return fail(400, 'Choose today or a day within the next 30 days.');
      Object.assign(zone, { parent: parent.id, captain: who.person, day: date, expires: endOfDay(date) });
    } else if (draft.replaces) {
      const target = byId.get(draft.replaces);
      if (!target || target.team !== draft.team || kindOf(target) !== 'boundary' || (!live(target, now) && zoneState(target, now) !== 'inactive'))
        return fail(400, 'Choose a current zone of this space to change.');
      if (target.locked) return fail(409, 'This zone is locked. Ask an administrator.');
      Object.assign(zone, { replaces: target.id, replacesVersion: target.version ?? 0 });
    }
    zone.color = zoneColor(zone);
    record('Proposed', undefined, zone);
    return done(
      kind === 'sub' ? 'Sub-zone proposed. Your supervisor reviews it first.' : 'Zone proposed for administrator approval.',
      [kind === 'sub'
        ? { to: 'supervisors', team: zone.team, id: 'zone:' + zone.id + ':1', text: notify.review }
        : { to: 'admins', id: 'zone:' + zone.id + ':1', text: notify.review }],
      { id: zone.id, warnings: names(overlapWarnings(zone, zones, now)).map((n) => 'Overlaps ' + n) },
    );
  }
  if (action === 'withdrawZone') {
    const before = current();
    if (isResult(before)) return before;
    if (before.proposer !== who.person || !pending(before, now)) return fail(403, 'Only a waiting proposal of yours can be withdrawn.');
    record('Withdrawn', before, { ...before, status: 'withdrawn', closed: now, version: (before.version ?? 0) + 1 });
    return done('Proposal withdrawn.');
  }
  if (action === 'reviewZone') {
    const before = current();
    if (isResult(before)) return before;
    const step = reviewStep(who, before, now);
    if (!step) return fail(403, 'This proposal is not waiting for your decision.');
    const decision = z.enum(['approve', 'reject']).parse(body.decision);
    const comment = note.parse(body.note) || undefined;
    if (decision === 'reject' && (!comment || comment.length < 3)) return fail(400, 'Give a short reason for rejecting.');
    const review = {
      by: who.person,
      at: now,
      role: step === 'endorse' ? ('Supervisor' as const) : ('Admin' as const),
      decision: decision === 'reject' ? ('rejected' as const) : step === 'endorse' ? ('endorsed' as const) : ('approved' as const),
      note: comment,
    };
    const version = (before.version ?? 0) + 1;
    const reviews = [...(before.reviews ?? []), review];
    const tell = (n: number): ZoneNotice[] =>
      before.proposer ? [{ to: 'person', person: before.proposer, id: 'zone:' + before.id + ':' + n, text: notify.decided }] : [];
    if (decision === 'reject') {
      record('Rejected', before, { ...before, status: 'rejected', reviews, closed: now, version });
      return done('Proposal rejected.', tell(version));
    }
    if (step === 'endorse') {
      record('Endorsed', before, { ...before, status: 'endorsed', reviews, version });
      return done('Endorsed. An administrator gives final approval.', [
        { to: 'admins', id: 'zone:' + before.id + ':' + version, text: notify.review },
        ...tell(version),
      ]);
    }
    if (!spaces.has(before.team)) return fail(409, 'This operational space is no longer active.');
    if (kindOf(before) === 'sub') {
      const parent = before.parent ? byId.get(before.parent) : undefined;
      if (!parent || !live(parent, now) || !within(before, parent))
        return fail(409, 'The parent zone changed and no longer contains this sub-zone. Reject it and ask for a new proposal.');
    }
    if (before.replaces) {
      const target = byId.get(before.replaces);
      if (!target || (target.version ?? 0) !== before.replacesVersion || target.locked)
        return fail(409, 'The zone this proposal changes was edited since. Reject it and ask for a new proposal.');
      const outside = children(target).filter((c) => !within(c, { ...target, points: before.points, radius: before.radius }));
      if (outside.length)
        return fail(409, 'The new shape would leave sub-zones outside: ' + names(outside).join(', ') + '.');
      record('Replaced', target, {
        ...target,
        name: before.name,
        points: before.points,
        radius: before.radius,
        color: before.color,
        indoor: before.indoor,
        version: (target.version ?? 0) + 1,
      });
      record('Approved', before, { ...before, status: 'approved', reviews, closed: now, version });
      return done('Approved. ' + target.name + ' now uses the proposed shape.', tell(version));
    }
    record('Approved', before, { ...before, status: 'active', reviews, version });
    return done('Approved · ' + before.name + ' is active.', tell(version));
  }
  return fail(400, 'Unknown zone action.');
}
