import { NextRequest, NextResponse } from 'next/server';
import { loadPortalProfile } from '@/app/lib/portal/volunteer-data';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { activeLostFoundTeamForCohort, isOwnedLostFoundPhotoPath, isValidLostFoundPhoto, lostFoundErrorResponse } from '@/app/lib/lost-found/server';
import { lostFoundReportSchema } from '@/app/lib/lost-found/shared';
import { signVolunteerPhotoUrl } from '@/app/lib/storage/volunteer-photos';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

async function loadVolunteer(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return { error: portalUnauthorized() } as const;

  const supabase = getSupabaseAdmin();
  const profile = await loadPortalProfile(supabase, session.registrationUuid);
  if (!profile) return { error: portalUnauthorized() } as const;
  if (profile.review_status !== 'approved') {
    return {
      error: NextResponse.json(
        { error: 'NOT_APPROVED', message: 'Only approved volunteers can use Lost & Found.' },
        { status: 403 },
      ),
    } as const;
  }
  return { session, profile, supabase } as const;
}

export async function GET(request: NextRequest) {
  try {
    const context = await loadVolunteer(request);
    if ('error' in context) return context.error;
    const { session, profile, supabase } = context;

    const { data: cohort, error: cohortError } = await supabase
      .from('ops_cohorts')
      .select('id')
      .eq('code', profile.cohort)
      .maybeSingle();
    if (cohortError) throw cohortError;

    const team = cohort ? await activeLostFoundTeamForCohort(supabase, cohort.id) : null;
    const reportsQuery = supabase
      .from('ops_lost_found_reports')
      .select('id, reference_code, report_type, item_category, description, location, occurred_on, status, photo_path, participant_name, created_at')
      .eq('reporter_registration_id', session.registrationUuid)
      .order('created_at', { ascending: false });
    const reportsResult = cohort
      ? await reportsQuery.eq('cohort_id', cohort.id)
      : { data: [], error: null };
    if (reportsResult.error) throw reportsResult.error;

    const params = request.nextUrl.searchParams;
    const search = (params.get('q') || '').trim().replace(/[%_\\]/g, ' ').slice(0, 100);
    const category = params.get('category') || '';
    let searchResults: Array<Record<string, unknown>> = [];
    if (cohort && team) {
      const makeSearch = () => supabase
        .from('ops_lost_found_reports')
        .select('id, reference_code, item_category, description, location, occurred_on, status, photo_path')
        .eq('cohort_id', cohort.id)
        .eq('team_id', team.id)
        .eq('report_type', 'found')
        .in('status', ['open', 'under_review', 'matched'])
        .order('occurred_on', { ascending: false })
        .limit(100);

      if (search || category) {
        const searchResultsByField = search
          ? await Promise.all([
              makeSearch().ilike('description', `%${search}%`),
              makeSearch().ilike('location', `%${search}%`),
              makeSearch().ilike('item_category', `%${search}%`),
              makeSearch().eq('reference_code', search.toUpperCase()),
            ])
          : [await makeSearch()];
        for (const result of searchResultsByField) {
          if (result.error) throw result.error;
        }
        const byId = new Map(
          searchResultsByField.flatMap((result) => (result.data ?? []).map((row) => [row.id, row] as const)),
        );
        searchResults = [...byId.values()]
          .filter((row) => !category || row.item_category === category)
          .slice(0, 100);
      }
    }

    const reports = await Promise.all((reportsResult.data ?? []).map(async (row) => {
      const { photo_path: photoPath, ...safe } = row;
      return {
        ...safe,
        photoUrl: photoPath ? await signVolunteerPhotoUrl(photoPath) : null,
      };
    }));

    const foundItems = await Promise.all(searchResults.map(async (row) => {
      const { photo_path: photoPath, ...safe } = row;
      return {
        ...safe,
        photoUrl: photoPath ? await signVolunteerPhotoUrl(String(photoPath)) : null,
      };
    }));

    return NextResponse.json({
      configured: Boolean(team),
      reports,
      foundItems,
    });
  } catch (error) {
    return lostFoundErrorResponse(error, 'portal_lost_found_fetch_error', 'FETCH_FAILED');
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await loadVolunteer(request);
    if ('error' in context) return context.error;
    const { session, profile, supabase } = context;

    const parsed = lostFoundReportSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID', message: parsed.error.issues[0]?.message || 'Check the report details.' },
        { status: 400 },
      );
    }

    const { data: cohort, error: cohortError } = await supabase
      .from('ops_cohorts')
      .select('id')
      .eq('code', profile.cohort)
      .maybeSingle();
    if (cohortError) throw cohortError;
    if (!cohort) {
      return NextResponse.json({ error: 'COHORT_NOT_FOUND', message: 'Your event is not configured for Lost & Found.' }, { status: 409 });
    }

    const team = await activeLostFoundTeamForCohort(supabase, cohort.id);
    if (!team) {
      return NextResponse.json({ error: 'TEAM_NOT_CONFIGURED', message: 'Ask the event desk to configure a Lost & Found team.' }, { status: 503 });
    }

    const photoPath = parsed.data.photoPath || null;
    if (photoPath) {
      if (!isOwnedLostFoundPhotoPath(photoPath, 'portal', session.registrationUuid)) {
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
        reporter_name: [profile.first_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ').trim(),
        reporter_registration_id: session.registrationUuid,
      })
      .select('id, reference_code')
      .single();
    if (error) throw error;
    return NextResponse.json({ id: data.id, referenceCode: data.reference_code }, { status: 201 });
  } catch (error) {
    return lostFoundErrorResponse(error, 'portal_lost_found_submit_error', 'SAVE_FAILED');
  }
}
