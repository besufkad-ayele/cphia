import { NextRequest, NextResponse } from 'next/server';
import { hasCapability } from '@/app/lib/admin/permissions';
import { dbError, requireFeature } from '@/app/lib/admin/guard';
import { logActivity } from '@/app/lib/admin/activity';
import { supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { accessibleLostFoundTeamIds, activeLostFoundTeamForCohort, isOwnedLostFoundPhotoPath, isValidLostFoundPhoto } from '@/app/lib/lost-found/server';
import { lostFoundReportSchema } from '@/app/lib/lost-found/shared';
import { signVolunteerPhotoUrl } from '@/app/lib/storage/volunteer-photos';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const gate = await requireFeature(request, 'lost_found');
  if (!gate.ok) return gate.error;

  const canView = hasCapability(gate.session, 'lost_found.view');
  const canReport = hasCapability(gate.session, 'lost_found.report');
  const canManage = hasCapability(gate.session, 'lost_found.manage');
  if (!canView && !canReport) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const teamIds = await accessibleLostFoundTeamIds(supabase, gate.session);

    let reportsQuery = supabase
      .from('ops_lost_found_reports')
      .select('id, reference_code, cohort_id, team_id, report_type, item_category, description, location, occurred_on, photo_path, status, reporter_name, participant_name, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(250);

    if (gate.session.role === 'super_admin') {
      // Super admins can review all event records.
    } else if (canView && teamIds.length) {
      reportsQuery = reportsQuery.in('team_id', teamIds);
    } else {
      reportsQuery = reportsQuery.eq('reporter_admin_id', gate.session.id);
    }

    const [reportsResult, teamsResult] = await Promise.all([
      reportsQuery,
      supabase
        .from('ops_teams')
        .select('id, cohort_id, ops_cohorts(id, name, code, status)')
        .eq('is_lost_and_found', true)
        .eq('status', 'active'),
    ]);
    if (reportsResult.error) throw reportsResult.error;
    if (teamsResult.error) throw teamsResult.error;

    const returnedReportIds = canManage
      ? (reportsResult.data ?? [])
          .filter((report) => report.status === 'returned' && report.report_type === 'found')
          .map((report) => report.id)
      : [];
    const handoversResult = returnedReportIds.length
      ? await supabase
          .from('ops_lost_found_handovers')
          .select('report_id, participant_badge_id, participant_name, returned_by, returned_at, handover_note')
          .in('report_id', returnedReportIds)
      : { data: [], error: null };
    if (handoversResult.error) throw handoversResult.error;

    const handoverAdminIds = [...new Set((handoversResult.data ?? [])
      .map((handover) => handover.returned_by)
      .filter((id): id is string => Boolean(id)))];
    const handoverAdminsResult = handoverAdminIds.length
      ? await supabase.from('admins').select('id, full_name').in('id', handoverAdminIds)
      : { data: [], error: null };
    if (handoverAdminsResult.error) throw handoverAdminsResult.error;
    const handoverAdminNames = new Map((handoverAdminsResult.data ?? []).map((admin) => [admin.id, admin.full_name]));
    const handoversByReportId = new Map((handoversResult.data ?? []).map((handover) => [
      handover.report_id,
      {
        participantBadgeId: handover.participant_badge_id,
        participantName: handover.participant_name,
        returnedBy: handover.returned_by,
        returnedByName: handover.returned_by ? handoverAdminNames.get(handover.returned_by) || null : null,
        returnedAt: handover.returned_at,
        handoverNote: handover.handover_note,
      },
    ]));

    const scope = gate.session.role === 'super_admin'
      ? null
      : await supervisedTeamIds(supabase, gate.session);
    const teams = (teamsResult.data ?? []).filter((team) => {
      if (gate.session.role === 'super_admin') return true;
      if (scope) return teamIds.includes(team.id);
      return canReport && !canView;
    });
    const reports = await Promise.all((reportsResult.data ?? []).map(async (report) => {
      const { photo_path: photoPath, ...safe } = report;
      const cohortRow = teams.find((team) => team.cohort_id === report.cohort_id);
      const cohort = cohortRow
        ? Array.isArray(cohortRow.ops_cohorts) ? cohortRow.ops_cohorts[0] : cohortRow.ops_cohorts
        : null;
      return {
        ...safe,
        photoUrl: photoPath ? await signVolunteerPhotoUrl(photoPath) : null,
        handover: handoversByReportId.get(report.id) || null,
        cohort: cohort ? { id: cohort.id, name: cohort.name, code: cohort.code } : null,
      };
    }));

    return NextResponse.json({
      canReport,
      canView,
      canManage,
      reports,
      cohorts: teams.map((team) => {
        const cohort = Array.isArray(team.ops_cohorts) ? team.ops_cohorts[0] : team.ops_cohorts;
        return cohort && cohort.status !== 'closed'
          ? { id: cohort.id, name: cohort.name, code: cohort.code }
          : null;
      }).filter(Boolean),
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireFeature(request, 'lost_found');
  if (!gate.ok) return gate.error;
  if (!hasCapability(gate.session, 'lost_found.report')) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const parsed = lostFoundReportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !parsed.data.cohortId) {
    return NextResponse.json(
      { error: 'INVALID', message: parsed.success ? 'Choose an event.' : parsed.error.issues[0]?.message || 'Check the report details.' },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: cohort, error: cohortError } = await supabase
      .from('ops_cohorts')
      .select('id, status')
      .eq('id', parsed.data.cohortId)
      .maybeSingle();
    if (cohortError) throw cohortError;
    if (!cohort || cohort.status === 'closed') {
      return NextResponse.json({ error: 'COHORT_NOT_FOUND', message: 'Choose an active event.' }, { status: 404 });
    }

    const team = await activeLostFoundTeamForCohort(supabase, cohort.id);
    if (!team) {
      return NextResponse.json({ error: 'TEAM_NOT_CONFIGURED', message: 'Configure an active Lost & Found team for this event first.' }, { status: 409 });
    }

    if (gate.session.role !== 'super_admin') {
      const assigned = await supervisedTeamIds(supabase, gate.session);
      if (assigned && !assigned.includes(team.id)) {
        return NextResponse.json({ error: 'FORBIDDEN', message: 'You can only report for your assigned Lost & Found team.' }, { status: 403 });
      }
    }

    const photoPath = parsed.data.photoPath || null;
    if (photoPath) {
      if (!isOwnedLostFoundPhotoPath(photoPath, 'admin', gate.session.id)) {
        return NextResponse.json({ error: 'INVALID_PHOTO', message: 'Upload the photo again before submitting.' }, { status: 400 });
      }
      if (!(await isValidLostFoundPhoto(supabase, photoPath))) {
        return NextResponse.json({ error: 'INVALID_PHOTO', message: 'The uploaded file is not a valid JPEG photo.' }, { status: 400 });
      }
    }

    const { data, error } = await supabase
      .from('ops_lost_found_reports')
      .insert({
        cohort_id: cohort.id,
        team_id: team.id,
        report_type: parsed.data.reportType,
        item_category: parsed.data.itemCategory,
        description: parsed.data.description,
        location: parsed.data.location,
        occurred_on: parsed.data.occurredOn,
        photo_path: photoPath,
        participant_name: parsed.data.reportType === 'lost' ? parsed.data.participantName || null : null,
        reporter_name: gate.session.fullName,
        reporter_admin_id: gate.session.id,
      })
      .select('id, reference_code')
      .single();
    if (error) throw error;

    await logActivity({
      actor: gate.session,
      action: 'lost_found.report',
      summary: `${gate.session.fullName} submitted a ${parsed.data.reportType} item report`,
      entityType: 'lost_found_report',
      entityId: data.id,
      metadata: { cohortId: cohort.id, reportType: parsed.data.reportType },
      request,
    });
    return NextResponse.json({ id: data.id, referenceCode: data.reference_code }, { status: 201 });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
