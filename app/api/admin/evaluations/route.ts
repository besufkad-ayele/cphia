import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError } from '@/app/lib/admin/guard';
import { hasCapability, hasFeature } from '@/app/lib/admin/permissions';
import { verifyAdminSession, unauthorized } from '@/app/lib/admin/session';
import { assertSupervisorOwnsShift, canLeadMarkAttendance, supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { serviceSummary, validRatings, type Ratings } from '@/app/lib/evaluations/points';

export const runtime = 'nodejs';

const RATED = ['present', 'late'];

function name(r: { first_name?: string | null; middle_name?: string | null; last_name?: string | null }) {
  return [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' ');
}

/** GET: shifts you can rate, one shift's people (?shiftId), or a person's record (?registration). */
export async function GET(request: NextRequest) {
  const session = await verifyAdminSession(request, true);
  if (!session) return unauthorized();
  const supabase = getSupabaseAdmin();
  const params = request.nextUrl.searchParams;

  try {
    const registration = params.get('registration');
    if (registration) {
      if (!hasFeature(session, 'volunteers') && !hasCapability(session, 'attendance.view')) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
      const [marks, evals] = await Promise.all([
        supabase.from('ops_attendance').select('status').eq('registration_id', registration),
        supabase
          .from('ops_evaluations')
          .select('punctual, tasks, teamwork, guests, note, created_at, ops_shifts(name, shift_date), admins(full_name)')
          .eq('registration_id', registration)
          .order('created_at', { ascending: false }),
      ]);
      if (marks.error) return dbError(marks.error);
      if (evals.error) return dbError(evals.error);
      const rows = (evals.data ?? []) as unknown as Array<Ratings & {
        note: string;
        created_at: string;
        ops_shifts: { name: string; shift_date: string } | null;
        admins: { full_name: string } | null;
      }>;
      return NextResponse.json({
        summary: serviceSummary(marks.data ?? [], rows),
        evaluations: rows.map((r) => ({
          shift: r.ops_shifts?.name ?? '',
          date: r.ops_shifts?.shift_date ?? r.created_at.slice(0, 10),
          by: r.admins?.full_name ?? '',
          ratings: { punctual: r.punctual, tasks: r.tasks, teamwork: r.teamwork, guests: r.guests },
          note: r.note,
        })),
      });
    }

    if (!hasCapability(session, 'attendance.mark') || !canLeadMarkAttendance(session)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const shiftId = params.get('shiftId');
    if (shiftId) {
      const shift = await supabase.from('ops_shifts').select('id, name, shift_date, kind, team_id').eq('id', shiftId).maybeSingle();
      if (shift.error) return dbError(shift.error);
      if (!shift.data) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      const owns = await assertSupervisorOwnsShift(supabase, session, shift.data);
      if (!owns.ok) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      const [marks, evals] = await Promise.all([
        supabase
          .from('ops_attendance')
          .select('status, registrations(id, registration_id, first_name, middle_name, last_name)')
          .eq('shift_id', shiftId)
          .in('status', RATED),
        supabase.from('ops_evaluations').select('registration_id, punctual, tasks, teamwork, guests, note').eq('shift_id', shiftId),
      ]);
      if (marks.error) return dbError(marks.error);
      if (evals.error) return dbError(evals.error);
      const byPerson = new Map((evals.data ?? []).map((e) => [e.registration_id as string, e]));
      const people = ((marks.data ?? []) as unknown as Array<{
        status: string;
        registrations: { id: string; registration_id: string; first_name: string; middle_name: string | null; last_name: string } | null;
      }>)
        .filter((m) => m.registrations)
        .map((m) => {
          const e = byPerson.get(m.registrations!.id);
          return {
            id: m.registrations!.id,
            code: m.registrations!.registration_id,
            name: name(m.registrations!),
            status: m.status,
            ratings: e ? { punctual: e.punctual, tasks: e.tasks, teamwork: e.teamwork, guests: e.guests } : null,
            note: e?.note ?? '',
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      return NextResponse.json({ shift: shift.data, people });
    }

    const teamIds = await supervisedTeamIds(supabase, session);
    let query = supabase
      .from('ops_shifts')
      .select('id, name, shift_date, team_id, ops_teams(name)')
      .eq('kind', 'ops')
      .lte('shift_date', new Date().toISOString().slice(0, 10))
      .order('shift_date', { ascending: false })
      .limit(80);
    if (teamIds) query = teamIds.length ? query.in('team_id', teamIds) : query.eq('team_id', '00000000-0000-0000-0000-000000000000');
    const shifts = await query;
    if (shifts.error) return dbError(shifts.error);
    const ids = (shifts.data ?? []).map((s) => s.id as string);
    const [marked, rated] = ids.length
      ? await Promise.all([
          supabase.from('ops_attendance').select('shift_id').in('shift_id', ids).in('status', RATED),
          supabase.from('ops_evaluations').select('shift_id').in('shift_id', ids),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
    if (marked.error) return dbError(marked.error);
    if (rated.error) return dbError(rated.error);
    const count = (rows: Array<{ shift_id: string }>) =>
      rows.reduce((m, r) => m.set(r.shift_id, (m.get(r.shift_id) ?? 0) + 1), new Map<string, number>());
    const onDuty = count((marked.data ?? []) as Array<{ shift_id: string }>);
    const done = count((rated.data ?? []) as Array<{ shift_id: string }>);
    return NextResponse.json({
      shifts: (shifts.data ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        date: s.shift_date,
        team: (s.ops_teams as unknown as { name: string } | null)?.name ?? '',
        onDuty: onDuty.get(s.id as string) ?? 0,
        rated: done.get(s.id as string) ?? 0,
      })),
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

/** POST: rate one person on one shift. */
export async function POST(request: NextRequest) {
  const session = await verifyAdminSession(request, true);
  if (!session) return unauthorized();
  if (!hasCapability(session, 'attendance.mark') || !canLeadMarkAttendance(session)) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const shiftId = String(body?.shiftId || '');
  const registrationId = String(body?.registrationId || '');
  const ratings = validRatings(body ?? {});
  if (!shiftId || !registrationId || !ratings) {
    return NextResponse.json({ error: 'INVALID', message: 'Rate all four from 1 to 4.' }, { status: 400 });
  }
  const note = String(body?.note || '').trim().slice(0, 600);

  try {
    const supabase = getSupabaseAdmin();
    const shift = await supabase.from('ops_shifts').select('id, name, kind, team_id').eq('id', shiftId).maybeSingle();
    if (shift.error) return dbError(shift.error);
    if (!shift.data) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    const owns = await assertSupervisorOwnsShift(supabase, session, shift.data);
    if (!owns.ok) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    const mark = await supabase
      .from('ops_attendance')
      .select('status')
      .eq('shift_id', shiftId)
      .eq('registration_id', registrationId)
      .in('status', RATED)
      .maybeSingle();
    if (mark.error) return dbError(mark.error);
    if (!mark.data) {
      return NextResponse.json({ error: 'INVALID', message: 'Only people marked present or late on this shift can be rated.' }, { status: 400 });
    }
    const { error } = await supabase.from('ops_evaluations').upsert(
      { shift_id: shiftId, registration_id: registrationId, evaluator_id: session.id, ...ratings, note, updated_at: new Date().toISOString() },
      { onConflict: 'shift_id,registration_id' },
    );
    if (error) return dbError(error);
    void logActivity({
      actor: session,
      action: 'evaluations.rate',
      summary: `Rated a volunteer on ${shift.data.name}`,
      entityType: 'evaluation',
      entityId: registrationId,
      subject: { id: registrationId },
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
