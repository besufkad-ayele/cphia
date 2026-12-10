import { NextRequest, NextResponse } from 'next/server';
import {
  loadPortalDeployment,
  loadPortalFormProgress,
  loadPortalProfile,
} from '@/app/lib/portal/volunteer-data';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();

  try {
    const supabase = getSupabaseAdmin();
    const profile = await loadPortalProfile(supabase, session.registrationUuid);
    if (!profile) return portalUnauthorized();

    const forms = await loadPortalFormProgress(supabase, session.registrationUuid, profile.cohort);
    const deployment = forms.unlocked
      ? await loadPortalDeployment(supabase, session.registrationUuid)
      : { teams: [], shifts: [] };

    return NextResponse.json({
      profile: {
        id: profile.id,
        registrationId: profile.registration_id,
        firstName: profile.first_name,
        middleName: profile.middle_name,
        lastName: profile.last_name,
        email: profile.email,
        phone: profile.phone,
        sector: profile.sector,
        healthSubsectors: profile.health_subsectors ?? [],
        roleSubsectors: profile.role_subsectors ?? [],
        profession: profile.profession,
        residence: [profile.residence_region, profile.residence_detail].filter(Boolean).join(' · '),
        reviewStatus: profile.review_status,
        cohort: profile.cohort,
        locationRequested: Boolean(profile.location_request_at),
      },
      forms,
      deployment,
    });
  } catch (error) {
    console.error('portal_me_error', error);
    return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
  }
}
