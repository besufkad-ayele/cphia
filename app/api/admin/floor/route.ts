import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { parseSector } from '@/app/lib/admin/registration-filters';
import {
  capacityGap,
  checkedInPeople,
  localDateParam,
  localTimeParam,
  shiftMatchesSectorFilter,
  shiftPhase,
  shiftSectorLabel,
  sortFloorShifts,
  summarizeMarks,
  uniqueCheckedInPeople,
  type FloorMark,
} from '@/app/lib/admin/floor-board';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { hasCapability } from '@/app/lib/admin/permissions';
import type { AdminSession } from '@/app/lib/admin/session';
import { supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';

const STATUS_RANK: Record<AttendanceStatus, number> = {
  present: 4,
  late: 3,
  excused: 2,
  absent: 1,
};

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function asStatus(value: string | null | undefined): AttendanceStatus | null {
  if (value === 'present' || value === 'late' || value === 'absent' || value === 'excused') return value;
  return null;
}

/** Best status across a person's marks for the day (present beats late beats excused beats absent). */
function rollupUniquePeople(marks: FloorMark[]) {
  const byPerson = new Map<string, AttendanceStatus>();
  for (const mark of marks) {
    const personId = mark.registration_id;
    const status = asStatus(mark.status);
    if (!personId || !status) continue;
    const current = byPerson.get(personId);
    if (!current || STATUS_RANK[status] > STATUS_RANK[current]) {
      byPerson.set(personId, status);
    }
  }

  const totals = { present: 0, late: 0, absent: 0, excused: 0, people: byPerson.size };
  for (const status of byPerson.values()) {
    totals[status] += 1;
  }
  return totals;
}

export async function GET(request: NextRequest) {
  let session: AdminSession;
  const gate = await requireCapability(request, 'floor.view');
  if (gate.ok) {
    session = gate.session;
  } else {
    const attendanceGate = await requireCapability(request, 'attendance.view');
    if (!attendanceGate.ok) return gate.error;
    session = attendanceGate.session;
  }
  const showTeamRollups = hasCapability(session, 'floor.teams') || hasCapability(session, 'floor.view');

  const date = localDateParam(request.nextUrl.searchParams.get('date'));
  const time = localTimeParam(request.nextUrl.searchParams.get('time'));
  const cohortId = request.nextUrl.searchParams.get('cohortId') || '';
  const sector = parseSector(request.nextUrl.searchParams.get('sector'));

  try {
    const supabase = getSupabaseAdmin();
    const scopedTeamIds = await supervisedTeamIds(supabase, session);
    let shiftsQuery = supabase
      .from('ops_shifts')
      .select(
        'id, name, shift_date, start_time, end_time, location, capacity, kind, team_id, sheet_status, cohort_id, sector, sectors, ops_cohorts(name, code), ops_teams(id, name, code), ops_attendance(status, registration_id, registrations(first_name, middle_name, last_name, registration_id))',
      )
      .eq('shift_date', date)
      .order('start_time', { ascending: true });
    if (cohortId) shiftsQuery = shiftsQuery.eq('cohort_id', cohortId);
    if (scopedTeamIds) {
      if (!scopedTeamIds.length) {
        return NextResponse.json({
          date,
          time,
          sector,
          totals: { present: 0, late: 0, absent: 0, excused: 0, gap: 0, shifts: 0, people: 0, live: 0, checkedIn: 0 },
          shifts: [],
          live: [],
          nextUp: null,
          teams: [],
          cohorts: [],
          allTeams: [],
          scoped: true,
        });
      }
      shiftsQuery = shiftsQuery.eq('kind', 'ops').in('team_id', scopedTeamIds);
    }

    const [shiftsResult, cohorts, teams] = await Promise.all([
      shiftsQuery,
      supabase.from('ops_cohorts').select('id, name, code').order('name'),
      supabase.from('ops_teams').select('id, name, code, cohort_id, status').eq('status', 'active').order('name'),
    ]);
    if (shiftsResult.error) return dbError(shiftsResult.error);

    const allMarks: FloorMark[] = [];
    const marksByTeam = new Map<string, { teamId: string; teamName: string; marks: FloorMark[]; gap: number; shifts: number }>();

    const shifts = sortFloorShifts(
      (shiftsResult.data ?? [])
        .filter((shift) => shiftMatchesSectorFilter(shift, sector))
        .map((shift) => {
          const marks = (Array.isArray(shift.ops_attendance) ? shift.ops_attendance : []) as FloorMark[];
          allMarks.push(...marks);
          const counts = summarizeMarks(marks);
          const capacity = shift.capacity || 0;
          const gap = capacityGap(capacity, counts.checkedIn);
          const phase = shiftPhase(shift.start_time, shift.end_time, time);
          const cohort = one(shift.ops_cohorts);
          const team = one(shift.ops_teams);
          if (team) {
            const current = marksByTeam.get(team.id) || {
              teamId: team.id,
              teamName: team.name,
              marks: [] as FloorMark[],
              gap: 0,
              shifts: 0,
            };
            current.marks.push(...marks);
            current.gap += gap;
            current.shifts += 1;
            marksByTeam.set(team.id, current);
          }
          const people = checkedInPeople(marks, 16);
          return {
            id: shift.id,
            name: shift.name,
            start: String(shift.start_time).slice(0, 5),
            end: String(shift.end_time).slice(0, 5),
            location: shift.location || '',
            kind: shift.kind || 'training',
            sheetStatus: shift.sheet_status || 'open',
            capacity,
            present: counts.present,
            late: counts.late,
            absent: counts.absent,
            excused: counts.excused,
            checkedIn: counts.checkedIn,
            totalMarked: counts.totalMarked,
            gap,
            phase,
            sectorLabel: shiftSectorLabel(shift),
            cohort: cohort ? { id: shift.cohort_id, name: cohort.name, code: cohort.code } : null,
            team: team ? { id: team.id, name: team.name, code: team.code } : null,
            checkedInPeople: people,
            checkedInMore: Math.max(0, counts.checkedIn - people.length),
          };
        }),
    );

    const dayPeople = rollupUniquePeople(allMarks);
    const live = shifts.filter((shift) => shift.phase === 'live');
    const nextUp = shifts.find((shift) => shift.phase === 'upcoming') || null;
    const totals = {
      present: dayPeople.present,
      late: dayPeople.late,
      absent: dayPeople.absent,
      excused: dayPeople.excused,
      people: dayPeople.people,
      checkedIn: uniqueCheckedInPeople(allMarks),
      gap: shifts.reduce((sum, shift) => sum + shift.gap, 0),
      shifts: shifts.length,
      live: live.length,
    };

    const byTeam = [...marksByTeam.values()].map((team) => {
      const people = rollupUniquePeople(team.marks);
      return {
        teamId: team.teamId,
        teamName: team.teamName,
        present: people.present,
        late: people.late,
        absent: people.absent,
        excused: people.excused,
        gap: team.gap,
        shifts: team.shifts,
      };
    });

    const shiftIds = shifts.map((shift) => shift.id);
    let locations: Array<{
      registrationId: string;
      shiftId: string | null;
      teamId: string | null;
      lat: number;
      lng: number;
      recordedAt: string;
      name: string;
      publicId: string;
      spaceName: string | null;
    }> = [];
    if (shiftIds.length) {
      const { data: locationRows } = await supabase
        .from('ops_checkin_locations')
        .select(
          'registration_id, shift_id, team_id, lat, lng, recorded_at, registrations(first_name, middle_name, last_name, registration_id), ops_teams(name)',
        )
        .in('shift_id', shiftIds)
        .order('recorded_at', { ascending: false })
        .limit(200);
      const seen = new Set<string>();
      for (const row of locationRows ?? []) {
        const key = `${row.registration_id}:${row.shift_id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const person = Array.isArray(row.registrations) ? row.registrations[0] : row.registrations;
        const team = Array.isArray(row.ops_teams) ? row.ops_teams[0] : row.ops_teams;
        locations.push({
          registrationId: row.registration_id as string,
          shiftId: (row.shift_id as string) || null,
          teamId: (row.team_id as string) || null,
          lat: Number(row.lat),
          lng: Number(row.lng),
          recordedAt: row.recorded_at as string,
          name: [person?.first_name, person?.middle_name, person?.last_name].filter(Boolean).join(' ').trim(),
          publicId: person?.registration_id || '',
          spaceName: team?.name || null,
        });
      }
    }

    return NextResponse.json({
      date,
      time,
      sector,
      totals,
      shifts,
      live,
      nextUp,
      teams: showTeamRollups
        ? byTeam.sort((a, b) => a.teamName.localeCompare(b.teamName))
        : [],
      cohorts: cohorts.data ?? [],
      allTeams: teams.data ?? [],
      locations,
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
