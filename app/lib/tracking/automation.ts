import { minute, type Check, type Fix, type Row, type Settings } from './model';

export function nextReading(previous: Fix | undefined, fix: Fix, settings: Settings) {
  if (!previous || fix.captured - previous.captured > settings.stale * minute) return settings.moving;
  const metres = Math.hypot(
    (fix.lat - previous.lat) * 111195,
    (fix.lng - previous.lng) * 111195 * Math.cos((fix.lat * Math.PI) / 180),
  );
  return metres <= Math.max(10, previous.accuracy, fix.accuracy) ? settings.stationary : settings.moving;
}

// Count only continuous evidence, never extend a departure just because time passed.
export function outsideStart(previous: Check | undefined, fix: Fix, settings: Settings, epoch: string) {
  if (
    previous?.result === 'Outside' &&
    previous.fix &&
    previous.epoch === epoch &&
    previous.fix.captured < fix.captured &&
    fix.captured - previous.fix.captured < settings.stale * minute
  )
    return previous.outsideSince ?? previous.fix.captured;
  return fix.captured;
}

export function monitoring(r: Row, now: number, s: Settings) {
  if (r.duty === 'Break' && r.dutyAt && now < r.end && now - r.dutyAt >= s.breakLimit * minute)
    return 'Break overdue';
  const c = r.last;
  if (r.duty !== 'On duty' || r.consent === false || !c?.fix || now >= r.end) return;
  if (now - c.fix.captured >= s.stale * minute) return 'Stale';
  if (c.result !== 'Outside') return;
  const duration = (c.fix.captured - (c.outsideSince ?? c.fix.captured)) / minute;
  if (duration >= s.supervisor) return 'Supervisor review';
  if (duration >= s.captain) return 'Captain review';
  return duration >= s.grace ? 'Outside' : 'Checking boundary';
}

export function coverage(rows: Row[], targets: Record<string, number | undefined>, now: number, s: Settings) {
  const teams = new Map<string, Row[]>();
  for (const r of rows) {
    if (!teams.has(r.team)) teams.set(r.team, []);
    teams.get(r.team)!.push(r);
  }
  return Array.from(teams, ([team, members]) => {
    const people = new Map<string, number>();
    for (const r of members) {
      if (r.role !== 'Volunteer' || r.duty !== 'On duty') continue;
      const c = r.last;
      const fresh = c?.fix && now - c.fix.captured < s.stale * minute && r.consent !== false;
      const score =
        fresh && c.result === 'Inside'
          ? 2
          : fresh && c.result === 'Outside' && r.monitor && r.monitor !== 'Checking boundary'
            ? 0
            : 1;
      people.set(r.person, Math.max(people.get(r.person) ?? 0, score));
    }
    const counts = [...people.values()];
    const inside = counts.filter((v) => v === 2).length;
    const unknown = counts.filter((v) => v === 1).length;
    const required = Object.hasOwn(targets, team) ? targets[team] : undefined;
    return {
      team,
      space: members[0].space,
      venue: members[0].venue,
      required,
      inside,
      unknown,
      gap: required === undefined ? 0 : Math.max(0, required - inside - unknown),
      extra: required === undefined ? 0 : Math.max(0, inside - required),
      captain: members.some((r) => r.role === 'Zone captain' && r.duty === 'On duty'),
    };
  });
}

export function suggestions(groups: ReturnType<typeof coverage>) {
  const donors = groups.map((g) => ({ ...g }));
  const result: string[] = [];
  for (const g of groups) {
    let need = g.gap;
    for (const d of donors) {
      if (!need || !d.extra || !g.venue || g.venue !== d.venue || d.team === g.team) continue;
      const count = Math.min(need, d.extra);
      result.push(`Consider moving ${count} from ${d.space} to ${g.space} with supervisor approval.`);
      d.extra -= count;
      need -= count;
    }
  }
  return result;
}

export function floorIssues(
  rows: Row[],
  targets: Record<string, number | undefined>,
  now: number,
  s: Settings,
  showCaptain: boolean,
) {
  const issues: string[] = [];
  for (const g of coverage(rows, targets, now, s)) {
    if (g.gap) issues.push(g.space + ' · Short by at least ' + g.gap);
    if (showCaptain && !g.captain) issues.push(g.space + ' · No captain on duty');
  }
  for (const r of rows) {
    if (r.monitor === 'Break overdue') issues.push(r.space + ' · Break return needs confirmation');
    if (r.monitor === 'Stale' && r.stream) issues.push(r.space + ' · Location update overdue');
    if (r.monitor && ['Captain review', 'Supervisor review'].includes(r.monitor))
      issues.push(r.space + ' · Outside zone · ' + r.monitor);
    if (r.status === 'Escalated' || r.status === 'Missed') issues.push(r.space + ' · ' + r.status + ' check');
  }
  return issues;
}
