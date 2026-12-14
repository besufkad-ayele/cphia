import { NextRequest, NextResponse } from 'next/server';
import { loadPortalProfile } from '@/app/lib/portal/volunteer-data';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { activeLostFoundTeamForCohort, lostFoundErrorResponse } from '@/app/lib/lost-found/server';
import { createVolunteerPhotoUploadIntent } from '@/app/lib/storage/volunteer-photos';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();

  try {
    const supabase = getSupabaseAdmin();
    const profile = await loadPortalProfile(supabase, session.registrationUuid);
    if (!profile) return portalUnauthorized();
    if (profile.review_status !== 'approved') {
      return NextResponse.json({ error: 'NOT_APPROVED' }, { status: 403 });
    }

    const { data: cohort, error: cohortError } = await supabase
      .from('ops_cohorts')
      .select('id')
      .eq('code', profile.cohort)
      .maybeSingle();
    if (cohortError) throw cohortError;
    if (!cohort || !(await activeLostFoundTeamForCohort(supabase, cohort.id))) {
      return NextResponse.json({ error: 'TEAM_NOT_CONFIGURED' }, { status: 503 });
    }

    const body = await request.json().catch(() => null) as { slot?: string; mime?: string; size?: number } | null;
    if (body?.slot !== 'lostFound') {
      return NextResponse.json({ error: 'INVALID_SLOT' }, { status: 400 });
    }

    const intent = await createVolunteerPhotoUploadIntent({
      objectPath: `lost-found/portal/${session.registrationUuid}/${crypto.randomUUID()}.bin`,
      mime: String(body.mime || ''),
      size: Number(body.size || 0),
      imagesOnly: true,
    });
    if ('error' in intent) {
      return NextResponse.json({ error: intent.error }, { status: intent.error === 'PHOTO_TOO_LARGE' ? 413 : 400 });
    }
    return NextResponse.json(intent);
  } catch (error) {
    return lostFoundErrorResponse(error, 'portal_lost_found_upload_intent_error', 'UPLOAD_FAILED');
  }
}
