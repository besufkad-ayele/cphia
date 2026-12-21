import { minute, type Row, type Zone, type Check } from './model';
import { participantPoint, teamCenter, venueName, sampleRadius } from './venue';

export type PracticeRole = 'captain' | 'supervisor';

function reading(id: string, team: string, time: number, outside: boolean): Check {
  return {
    id: id + '-' + time, member: id, due: time, received: time, kind: 'Foreground',
    result: outside ? 'Outside' : 'Inside', flag: time + 20 * minute,
    escalate: time + 30 * minute, reminders: [time + 5 * minute, time + 10 * minute],
    fix: { ...participantPoint(id, team, outside), captured: time, accuracy: 5 },
  };
}

// A fixed fictional chain of command. No live roster, IDs, GPS or persistence.
export function practiceRoster(role: PracticeRole, time: number) {
  const rows: Row[] = [];
  const zones: Zone[] = [];
  const groups = [
    { team: 'gate', space: 'Welcome desk', captain: 'Liya', names: ['Hana', 'Dawit', 'Abel'] },
    { team: 'hall', space: 'Guest services', captain: 'Samuel', names: ['Eden', 'Sara', 'Mimi'] },
  ];
  for (const group of role === 'supervisor' ? groups : groups.slice(0, 1)) {
    const { team, space, captain, names } = group;
    zones.push({ id: team, name: space, team, points: [teamCenter(team)], radius: sampleRadius });
    for (const [index, name] of [...names, captain].entries()) {
      const lead = index === names.length;
      if (lead && role === 'captain') continue;
      const id = 'demo-' + team + '-' + index;
      const last = reading(id, team, time, team === 'gate' && index === 2);
      rows.push({
        id, person: id, code: id, name, team, space, sector: space,
        role: lead ? 'Zone captain' : 'Volunteer', captain: lead ? undefined : captain,
        shift: 'Practice', venue: venueName, start: time, end: time + 480 * minute,
        duty: 'On duty', status: last.result, monitor: last.result, last, stream: true,
      });
    }
  }
  return { rows, zones };
}

export function practiceCheck(rows: Row[], id: string, action: 'request' | 'answer', time: number) {
  return rows.map((row): Row => {
    if (row.id !== id) return row;
    if (action === 'request' && !row.pending) {
      const pending: Check = {
        id: id + '-request-' + time, member: id, due: time, kind: 'Manual', result: 'Pending',
        flag: time + 20 * minute, escalate: time + 30 * minute, reminders: [time + 5 * minute, time + 10 * minute],
      };
      return { ...row, pending, status: 'Pending', monitor: 'Pending' };
    }
    if (action !== 'answer' || !row.pending) return row;
    const last = { ...row.pending, result: 'Inside' as const, received: time,
      fix: reading(id, row.team, time, false).fix };
    return { ...row, pending: undefined, last, status: 'Inside', monitor: 'Inside' };
  });
}
