// Chain drill rules. The ladder uses the Medium alert timings: the supervisor joins after
// 2 minutes and admins after 5. Everything here is a coverage check of the chain, never a score.

export const DRILL_MINUTES = 30;
export const SUPERVISOR_AFTER = 2 * 60000;
export const ADMINS_AFTER = 5 * 60000;

export type Link = {
  drill_id: string;
  team_id: string;
  volunteer: string;
  captain: string | null;
  supervisors: string[];
  checked_in_at: string | null;
  captain_at: string | null;
  supervisor_at: string | null;
  supervisor_called_at?: string | null;
  admins_called_at?: string | null;
};
export type Stage = 'not checked in' | 'captain' | 'supervisor' | 'admins' | 'answered';
const t = (at: string | null | undefined) => (at ? Date.parse(at) : NaN);

/** Who should be answering this check-in right now. */
export function stage(l: Link, now: number): Stage {
  if (!l.checked_in_at) return 'not checked in';
  if (l.captain_at || l.supervisor_at) return 'answered';
  const waited = now - t(l.checked_in_at);
  if (l.captain && waited < SUPERVISOR_AFTER) return 'captain';
  if (l.supervisors.length && waited < ADMINS_AFTER) return 'supervisor';
  return 'admins';
}
export function captainMayAnswer(l: Link, me: string) {
  return l.captain === me && !!l.checked_in_at && !l.captain_at && !l.supervisor_at;
}
export function supervisorMayAnswer(l: Link, me: string, now: number) {
  const s = stage(l, now);
  return l.supervisors.includes(me) && (s === 'supervisor' || s === 'admins');
}

export type Gap = {
  team: string;
  teamName: string;
  kind: 'no supervisor' | 'no captain' | 'captain without phone' | 'supervisor without phone' | 'captain did not answer' | 'volunteers without phone' | 'reached admins';
  who?: string;
  count: number;
};
export type TeamCoverage = {
  id: string;
  name: string;
  volunteers: number;
  checkedIn: number;
  byCaptain: number;
  bySupervisor: number;
  waiting: number;
  reachedAdmins: number;
  medianSeconds: number | null;
  status: 'green' | 'amber' | 'red' | 'grey';
};
export type Coverage = {
  totals: Omit<TeamCoverage, 'id' | 'name' | 'status' | 'medianSeconds'>;
  teams: TeamCoverage[];
  gaps: Gap[];
};

/**
 * The coverage map: per team, how far the chain carried, and every broken link by name.
 * `phones` holds 'v:'/'a:' ids that have a phone registered for notifications.
 */
export function coverage(
  links: Link[],
  names: { teams: Map<string, string>; admins: Map<string, string> },
  phones: Set<string>,
  now: number,
): Coverage {
  const byTeam = new Map<string, Link[]>();
  for (const l of links) byTeam.set(l.team_id, [...(byTeam.get(l.team_id) ?? []), l]);
  const gaps: Gap[] = [];
  const teams: TeamCoverage[] = [];
  for (const [id, list] of byTeam) {
    const teamName = names.teams.get(id) || 'Unnamed team';
    const gap = (kind: Gap['kind'], count: number, who?: string) =>
      count && gaps.push({ team: id, teamName, kind, count, ...(who ? { who } : {}) });
    const stages = list.map((l) => stage(l, now));
    const checkedIn = list.filter((l) => l.checked_in_at).length;
    const byCaptain = list.filter((l) => l.captain_at).length;
    const bySupervisor = list.filter((l) => l.supervisor_at && !l.captain_at).length;
    const reachedAdmins = stages.filter((s) => s === 'admins').length;
    const waiting = stages.filter((s) => s === 'captain' || s === 'supervisor').length;
    const times = list
      .filter((l) => l.checked_in_at && (l.captain_at || l.supervisor_at))
      .map((l) => (t(l.captain_at ?? l.supervisor_at) - t(l.checked_in_at)) / 1000)
      .sort((a, b) => a - b);
    const supervisors = [...new Set(list.flatMap((l) => l.supervisors))];
    const captains = [...new Set(list.map((l) => l.captain).filter((c): c is string => !!c))];
    gap('no supervisor', supervisors.length ? 0 : 1);
    gap('no captain', list.filter((l) => !l.captain).length);
    for (const c of captains) {
      if (!phones.has('a:' + c)) gap('captain without phone', 1, names.admins.get(c) || 'A captain');
      const missed = list.filter(
        (l) => l.captain === c && l.checked_in_at && !l.captain_at && now - t(l.checked_in_at) >= SUPERVISOR_AFTER,
      ).length;
      gap('captain did not answer', missed, names.admins.get(c) || 'A captain');
    }
    for (const s of supervisors)
      if (!phones.has('a:' + s)) gap('supervisor without phone', 1, names.admins.get(s) || 'A supervisor');
    gap('volunteers without phone', list.filter((l) => !phones.has('v:' + l.volunteer)).length);
    gap('reached admins', reachedAdmins);
    const structural = !supervisors.length || reachedAdmins > 0;
    const weak =
      bySupervisor > 0 ||
      list.some((l) => !l.captain) ||
      captains.some((c) => !phones.has('a:' + c)) ||
      gaps.some((g) => g.team === id && g.kind === 'captain did not answer');
    teams.push({
      id,
      name: teamName,
      volunteers: list.length,
      checkedIn,
      byCaptain,
      bySupervisor,
      waiting,
      reachedAdmins,
      medianSeconds: times.length ? Math.round(times[Math.floor((times.length - 1) / 2)]) : null,
      status: structural ? 'red' : !checkedIn ? (weak ? 'amber' : 'grey') : weak ? 'amber' : 'green',
    });
  }
  const order = { red: 0, amber: 1, grey: 2, green: 3 };
  teams.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  const sum = (k: keyof TeamCoverage) => teams.reduce((n, x) => n + (x[k] as number), 0);
  return {
    totals: {
      volunteers: sum('volunteers'),
      checkedIn: sum('checkedIn'),
      byCaptain: sum('byCaptain'),
      bySupervisor: sum('bySupervisor'),
      waiting: sum('waiting'),
      reachedAdmins: sum('reachedAdmins'),
    },
    teams,
    gaps,
  };
}
