import { readAll } from '@/app/lib/supabase/read-all';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { seedAbsentRows } from '@/app/lib/admin/attendance-sheet';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { hasCapability, hasFeature } from '@/app/lib/admin/permissions';
import { isAttendanceStatus, sanitizeSearch, type AttendanceStatus } from '@/app/lib/admin/ops';
import { filterAndRankBySearch, personSearchFields } from '@/app/lib/admin/search';
import { unauthorized, verifyAdminSession } from '@/app/lib/admin/session';
import {
  assertSupervisorOwnsShift,
  canLeadMarkAttendance,
  canLeadSubmitAttendance,
  isTeamScopedLead,
  supervisedTeamIds,
} from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

type ShiftListRow = {
  id: string;
  name: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  location: string;
  capacity: number;
  kind?: string;
  team_id?: string | null;
  block_id?: string | null;
  sheet_status?: string;
  is_floor_default?: boolean;
  cohort_id?: string;
  ops_cohorts?: { name: string; code: string } | { name: string; code: string }[] | null;
  ops_teams?: { name: string; code: string } | { name: string; code: string }[] | null;
};

type BlockListRow = {
  id: string;
  name: string;
  kind: string;
  start_date: string;
  end_date: string;
  location: string;
  team_id?: string | null;
  is_floor_default?: boolean;
};

function volunteerDisplayName(person: {
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
}) {
  return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ').trim();
}

export async function GET(request: NextRequest) {
  const session = await verifyAdminSession(request, true);
  if (!session) return unauthorized();
  const canAttendance = hasCapability(session, 'attendance.view') || hasFeature(session, 'attendance');
  const canForms = hasFeature(session, 'forms');
  const canVolunteers = hasFeature(session, 'volunteers');
  const canTeams = hasFeature(session, 'teams');
  if (!canAttendance && !canForms && !canVolunteers && !canTeams) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const shiftId = request.nextUrl.searchParams.get('shiftId') || '';
  const search = sanitizeSearch(request.nextUrl.searchParams.get('q') || '');
  const scope = request.nextUrl.searchParams.get('scope') || '';
  const statusFilter = request.nextUrl.searchParams.get('status') || '';
  const searchOnly = scope === 'search';
  const metaOnly = scope === 'meta';

  try {
    const supabase = getSupabaseAdmin();
    const scopedTeamIds = await supervisedTeamIds(supabase, session);
    let shifts: ShiftListRow[] = [];
    let blocks: BlockListRow[] = [];
    if (canAttendance && !searchOnly) {
      let shiftQuery = supabase
        .from('ops_shifts')
        .select('id, name, shift_date, start_time, end_time, location, capacity, kind, team_id, block_id, sheet_status, is_floor_default, cohort_id, ops_cohorts(name, code), ops_teams(name, code)')
        .order('shift_date', { ascending: true })
        .order('start_time', { ascending: true });
      let blockQuery = supabase
        .from('ops_shift_blocks')
        .select('id, name, kind, start_date, end_date, location, team_id, is_floor_default')
        .order('start_date', { ascending: false });
      if (scopedTeamIds) {
        if (!scopedTeamIds.length) {
          shifts = [];
          blocks = [];
        } else {
          shiftQuery = shiftQuery.eq('kind', 'ops').in('team_id', scopedTeamIds);
          blockQuery = blockQuery.eq('kind', 'ops').in('team_id', scopedTeamIds);
          const [shiftResult, blockResult] = await Promise.all([shiftQuery, blockQuery]);
          if (shiftResult.error) return dbError(shiftResult.error);
          if (blockResult.error) return dbError(blockResult.error);
          shifts = (shiftResult.data ?? []) as ShiftListRow[];
          blocks = (blockResult.data ?? []) as BlockListRow[];
        }
      } else {
        const [shiftResult, blockResult] = await Promise.all([shiftQuery, blockQuery]);
        if (shiftResult.error) return dbError(shiftResult.error);
        if (blockResult.error) return dbError(blockResult.error);
        shifts = (shiftResult.data ?? []) as ShiftListRow[];
        blocks = (blockResult.data ?? []) as BlockListRow[];
      }
    }

    const defaultBlockId = blocks.find((block) => block.is_floor_default)?.id || null;
    const defaultShiftId = shifts.find((shift) => shift.is_floor_default)?.id
      || (defaultBlockId
        ? shifts.find((shift) => shift.block_id === defaultBlockId && (shift.sheet_status || 'open') === 'open')?.id
        : null)
      || shifts.find((shift) => (shift.sheet_status || 'open') === 'open')?.id
      || shifts[0]?.id
      || null;

    let rows: unknown[] = [];
    let lastPresentByPerson: Record<string, string> = {};
    let sheet: {
      seeded: number;
      sheetStatus: string;
      kind: string;
      teamName: string;
      counts: Record<string, number>;
    } | null = null;

    if (canAttendance && shiftId && !searchOnly && !metaOnly) {
      const { data: shift, error: shiftError } = await supabase
        .from('ops_shifts')
        .select('id, name, kind, team_id, cohort_id, sheet_status, ops_cohorts(code), ops_teams(name, code)')
        .eq('id', shiftId)
        .maybeSingle();
      if (shiftError) return dbError(shiftError);
      if (!shift) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

      const ownership = await assertSupervisorOwnsShift(supabase, session, shift);
      if (!ownership.ok) {
        return NextResponse.json({ error: 'FORBIDDEN', message: ownership.message }, { status: 403 });
      }

      let seeded = 0;
      if (shift.sheet_status !== 'verified') {
        const seed = await seedAbsentRows(supabase, shift, session.id);
        seeded = seed.seeded;
      }

      // Page by page: a shift can have more than the API's 1,000 rows per request.
      type SheetRow = {
        id: string; status: string; notes: string | null; checked_in_at: string | null; marked_by: string | null;
        registration_id: string; updated_at: string;
        registrations: { review_status?: string } & Record<string, unknown> | Array<{ review_status?: string } & Record<string, unknown>> | null;
      };
      const attendance = await readAll<SheetRow>((from, to) =>
        supabase
          .from('ops_attendance')
          .select('id, status, notes, checked_in_at, marked_by, registration_id, updated_at, registrations(id, registration_id, first_name, middle_name, last_name, sector, email, phone, review_status)')
          .eq('shift_id', shiftId)
          .order('updated_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to));
      if (attendance.error) return dbError(attendance.error as never);

      let allowedRegistrationIds: Set<string> | null = null;
      if (isTeamScopedLead(session) && shift.team_id) {
        const { data: scopedRows, error: scopedError } = await supabase
          .from('leadership_scope')
          .select('registration_id')
          .eq('admin_id', session.id)
          .eq('team_id', shift.team_id);
        if (scopedError) return dbError(scopedError);
        allowedRegistrationIds = new Set((scopedRows ?? []).map((r) => r.registration_id));
      }

      const approvedRows = (attendance.data ?? []).filter((row) => {
        const person = Array.isArray(row.registrations) ? row.registrations[0] : row.registrations;
        if (person?.review_status !== 'approved') return false;
        if (allowedRegistrationIds && !allowedRegistrationIds.has(row.registration_id)) return false;
        return true;
      });

      const isSuperAdmin = session.role === 'super_admin';
      let markerNames = new Map<string, string>();
      if (isSuperAdmin) {
        const markerIds = [...new Set(
          approvedRows
            .map((row) => row.marked_by)
            .filter((id): id is string => Boolean(id)),
        )];
        const MARKER_CHUNK = 100;
        for (let i = 0; i < markerIds.length; i += MARKER_CHUNK) {
          const chunk = markerIds.slice(i, i + MARKER_CHUNK);
          const { data: markers, error: markerError } = await supabase
            .from('admins')
            .select('id, full_name, email')
            .in('id', chunk);
          if (markerError) return dbError(markerError);
          for (const marker of markers ?? []) {
            markerNames.set(marker.id, marker.full_name || marker.email || 'Admin');
          }
        }
      }

      const redactCredentials = !isSuperAdmin;
      const allRows = approvedRows.map((row) => {
        const personRaw = Array.isArray(row.registrations) ? row.registrations[0] : row.registrations;
        let person: Record<string, unknown> | null =
          personRaw && typeof personRaw === 'object' ? { ...(personRaw as Record<string, unknown>) } : null;
        if (redactCredentials && person) {
          delete person.email;
          delete person.phone;
        }

        if (!isSuperAdmin) {
          const { marked_by: _markedBy, registrations: _regs, ...rest } = row;
          void _markedBy;
          void _regs;
          return { ...rest, registrations: person };
        }
        const markedByName = row.marked_by ? markerNames.get(row.marked_by) || null : null;
        return {
          ...row,
          registrations: person,
          marked_by_name: markedByName,
        };
      });

      const counts = { present: 0, late: 0, absent: 0, excused: 0, total: allRows.length };
      for (const row of allRows) {
        if (row.status in counts) counts[row.status as keyof typeof counts] += 1;
      }

      rows = statusFilter
        ? allRows.filter((row) => row.status === statusFilter)
        : allRows;

      const registrationIds = [...new Set(
        allRows.map((row) => row.registration_id).filter((id): id is string => Boolean(id)),
      )];
      // Chunk `.in(...)` — a full training sheet (~500–600 UUIDs) overflows PostgREST and returns "Bad Request".
      const PRIOR_CHUNK = 100;
      for (let i = 0; i < registrationIds.length; i += PRIOR_CHUNK) {
        const chunk = registrationIds.slice(i, i + PRIOR_CHUNK);
        const { data: priorMarks, error: priorError } = await supabase
          .from('ops_attendance')
          .select('registration_id, checked_in_at, status')
          .in('registration_id', chunk)
          .in('status', ['present', 'late'])
          .not('checked_in_at', 'is', null)
          .order('checked_in_at', { ascending: false })
          .limit(Math.min(chunk.length * 4, 800));
        if (priorError) return dbError(priorError);
        for (const mark of priorMarks ?? []) {
          if (!mark.registration_id || !mark.checked_in_at) continue;
          if (lastPresentByPerson[mark.registration_id]) continue;
          lastPresentByPerson[mark.registration_id] = mark.checked_in_at;
        }
      }

      const teamJoin = shift.ops_teams as { name?: string; code?: string } | { name?: string; code?: string }[] | null;
      const teamName = Array.isArray(teamJoin) ? teamJoin[0]?.name || '' : teamJoin?.name || '';
      sheet = {
        seeded,
        sheetStatus: shift.sheet_status || 'open',
        kind: shift.kind || 'training',
        teamName,
        counts,
      };
    }

    let matches: unknown[] = [];
    // Search-only: scoped leads only search assigned team members; never dump global cohort to them.
    if (search) {
      let pool: Array<Record<string, unknown>> = [];

      if (scopedTeamIds) {
        if (scopedTeamIds.length) {
          const { data: scopedRows, error: scopedError } = await supabase
            .from('leadership_scope')
            .select('registration_id')
            .eq('admin_id', session.id)
            .in('team_id', scopedTeamIds);
          if (scopedError) return dbError(scopedError);
          const allowedIds = [...new Set((scopedRows ?? []).map((r) => r.registration_id).filter(Boolean))];
          if (allowedIds.length) {
            const { data: memberRows, error: memberError } = await supabase
              .from('registrations')
              .select('id, registration_id, first_name, middle_name, last_name, sector, health_subsectors, role_subsectors, email, phone, review_status')
              .in('id', allowedIds)
              .eq('review_status', 'approved');
            if (memberError) return dbError(memberError);
            pool = (memberRows ?? []) as Array<Record<string, unknown>>;
          }
        }
      } else {
        // Every approved volunteer is searchable. `.limit(2000)` returned only 1,000.
        const people = await readAll<Record<string, unknown>>((from, to) =>
          supabase
            .from('registrations')
            .select('id, registration_id, first_name, middle_name, last_name, sector, health_subsectors, role_subsectors, email, phone')
            .eq('review_status', 'approved')
            .order('first_name', { ascending: true })
            .order('middle_name', { ascending: true })
            .order('last_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to));
        if (people.error) return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
        pool = (people.data ?? []) as Array<Record<string, unknown>>;
      }

      const ranked = filterAndRankBySearch(
        pool,
        search,
        (person) => [
          ...personSearchFields(person as Parameters<typeof personSearchFields>[0]),
          ...((person.health_subsectors as string[] | null) ?? []),
          ...((person.role_subsectors as string[] | null) ?? []),
        ],
        { limit: 40 },
      );
      if (session.role === 'super_admin') {
        matches = ranked;
      } else {
        matches = ranked.map((person) => {
          const { email: _email, phone: _phone, ...safe } = person as Record<string, unknown>;
          void _email;
          void _phone;
          return safe;
        });
      }
    }

    return NextResponse.json({
      shifts,
      blocks,
      rows,
      matches,
      sheet,
      defaultShiftId,
      defaultBlockId,
      lastPresentByPerson,
      leadAccess: {
        scoped: isTeamScopedLead(session),
        canMark: canLeadMarkAttendance(session),
        canSubmit: canLeadSubmitAttendance(session),
      },
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

type MarkInput = {
  registrationId: string;
  status: AttendanceStatus;
  notes: string;
};

function parseMarks(body: Record<string, unknown>): { shiftId: string; marks: MarkInput[] } | null {
  const shiftId = String(body.shiftId ?? '').trim();
  if (!shiftId) return null;

  if (Array.isArray(body.marks)) {
    const marks: MarkInput[] = [];
    for (const item of body.marks) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const registrationId = String(row.registrationId ?? '').trim();
      const status = String(row.status ?? '');
      if (!registrationId || !isAttendanceStatus(status)) continue;
      marks.push({
        registrationId,
        status,
        notes: String(row.notes ?? '').trim().slice(0, 400),
      });
    }
    return marks.length ? { shiftId, marks } : null;
  }

  const registrationId = String(body.registrationId ?? '').trim();
  const status = String(body.status ?? '');
  if (!registrationId || !isAttendanceStatus(status)) return null;
  return {
    shiftId,
    marks: [{
      registrationId,
      status,
      notes: String(body.notes ?? '').trim().slice(0, 400),
    }],
  };
}

export async function POST(request: NextRequest) {
  const gate = await requireCapability(request, 'attendance.mark');
  if (!gate.ok) return gate.error;
  if (!canLeadMarkAttendance(gate.session)) {
    return NextResponse.json(
      { error: 'FORBIDDEN', message: 'Your role cannot mark attendance on operational spaces.' },
      { status: 403 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parseMarks(body);
  if (!parsed) {
    return NextResponse.json({ error: 'INVALID' }, { status: 400 });
  }
  const { shiftId, marks } = parsed;

  try {
    const supabase = getSupabaseAdmin();
    const { data: shift, error: shiftError } = await supabase
      .from('ops_shifts')
      .select('id, sheet_status, kind, team_id')
      .eq('id', shiftId)
      .maybeSingle();
    if (shiftError) return dbError(shiftError);
    if (!shift) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const ownership = await assertSupervisorOwnsShift(supabase, gate.session, shift);
    if (!ownership.ok) {
      return NextResponse.json({ error: 'FORBIDDEN', message: ownership.message }, { status: 403 });
    }

    if (shift.sheet_status === 'verified') {
      return NextResponse.json(
        { error: 'LOCKED', message: 'This sheet is verified. Reopen it before changing marks.' },
        { status: 400 },
      );
    }

    if (shift.sheet_status === 'submitted'
      && !hasCapability(gate.session, 'attendance.verify')
      && !hasCapability(gate.session, 'attendance.reopen')) {
      return NextResponse.json(
        { error: 'LOCKED', message: 'This sheet is submitted. Floor staff cannot change marks until an admin reopens it.' },
        { status: 400 },
      );
    }

    const registrationIds = [...new Set(marks.map((mark) => mark.registrationId))];
    if (shift.kind === 'ops' && shift.team_id) {
      if (isTeamScopedLead(gate.session)) {
        const { data: scoped, error: scopedError } = await supabase
          .from('leadership_scope')
          .select('registration_id')
          .eq('admin_id', gate.session.id)
          .eq('team_id', shift.team_id)
          .in('registration_id', registrationIds);
        if (scopedError) return dbError(scopedError);
        const allowed = new Set((scoped ?? []).map((member) => member.registration_id));
        const outsider = registrationIds.find((id) => !allowed.has(id));
        if (outsider) {
          return NextResponse.json(
            { error: 'NOT_ON_TEAM', message: 'That volunteer is not in your assigned sector roster.' },
            { status: 403 },
          );
        }
      } else {
        const { data: members, error: memberError } = await supabase
          .from('ops_team_members')
          .select('registration_id')
          .eq('team_id', shift.team_id)
          .in('registration_id', registrationIds);
        if (memberError) return dbError(memberError);
        const allowed = new Set((members ?? []).map((member) => member.registration_id));
        const outsider = registrationIds.find((id) => !allowed.has(id));
        if (outsider) {
          return NextResponse.json(
            { error: 'NOT_ON_TEAM', message: 'That volunteer is not on this floor team.' },
            { status: 400 },
          );
        }
      }
    }

    const { data: volunteers, error: volunteerError } = await supabase
      .from('registrations')
      .select('id, first_name, middle_name, last_name, registration_id, review_status')
      .in('id', registrationIds);
    if (volunteerError) return dbError(volunteerError);
    const volunteerById = new Map((volunteers ?? []).map((volunteer) => [volunteer.id, volunteer]));
    for (const id of registrationIds) {
      const volunteer = volunteerById.get(id);
      if (!volunteer) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      if (volunteer.review_status !== 'approved') {
        return NextResponse.json(
          { error: 'NOT_APPROVED', message: 'Only approved volunteers can be marked on attendance.' },
          { status: 400 },
        );
      }
    }

    const now = new Date().toISOString();
    const rows = marks.map((mark) => ({
      shift_id: shiftId,
      registration_id: mark.registrationId,
      status: mark.status,
      notes: mark.notes,
      marked_by: gate.session.id,
      checked_in_at: mark.status === 'present' || mark.status === 'late' ? now : null,
      updated_at: now,
    }));

    const { error } = await supabase.from('ops_attendance').upsert(rows, {
      onConflict: 'shift_id,registration_id',
    });
    if (error) return dbError(error);

    if (marks.length === 1) {
      const mark = marks[0]!;
      const volunteer = volunteerById.get(mark.registrationId)!;
      const personName = volunteerDisplayName(volunteer);
      const publicId = String(volunteer.registration_id || '');
      await logActivity({
        actor: gate.session,
        action: 'attendance.mark',
        summary: `${gate.session.fullName} marked ${personName}${publicId ? ` (${publicId})` : ''} as ${mark.status}`,
        entityType: 'registration',
        entityId: mark.registrationId,
        subject: {
          id: volunteer.id,
          registrationId: publicId,
          name: personName,
        },
        metadata: {
          shiftId,
          registrationId: mark.registrationId,
          status: mark.status,
          notes: mark.notes,
          publicId,
          personName,
        },
        request,
      });
      return NextResponse.json({
        ok: true,
        status: mark.status,
        count: 1,
        person: {
          id: volunteer.id,
          registration_id: volunteer.registration_id,
          name: personName,
        },
      });
    }

    await logActivity({
      actor: gate.session,
      action: 'attendance.mark_batch',
      summary: `${gate.session.fullName} submitted ${marks.length} attendance marks`,
      entityType: 'shift',
      entityId: shiftId,
      subject: { id: shiftId, name: `Shift ${shiftId}` },
      metadata: {
        shiftId,
        count: marks.length,
        statuses: marks.reduce<Record<string, number>>((acc, mark) => {
          acc[mark.status] = (acc[mark.status] || 0) + 1;
          return acc;
        }, {}),
      },
      request,
    });

    return NextResponse.json({
      ok: true,
      count: marks.length,
      marks: marks.map((mark) => {
        const volunteer = volunteerById.get(mark.registrationId)!;
        return {
          registrationId: mark.registrationId,
          status: mark.status,
          person: {
            id: volunteer.id,
            registration_id: volunteer.registration_id,
            name: volunteerDisplayName(volunteer),
          },
        };
      }),
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
