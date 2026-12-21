import { NextResponse } from 'next/server';
import {
  getOpenRegistrationCohorts,
  getRegistrationOpen,
  registrationOpenEnvOverride,
} from '@/app/lib/registration-open';

export const runtime = 'nodejs';

/** Public: whether /register accepts new applications, and which cohorts are open. */
export async function GET() {
  const open = await getRegistrationOpen();
  const envOverride = registrationOpenEnvOverride();
  const source = envOverride == null ? 'desk' : 'env';
  const cohorts = open ? await getOpenRegistrationCohorts() : [];
  const cacheControl =
    source === 'env'
      ? 'public, s-maxage=86400, stale-while-revalidate=604800'
      : // a super admin's switch shows on the public pages within seconds, not minutes
        'public, s-maxage=5, stale-while-revalidate=10';

  return NextResponse.json(
    {
      open,
      source,
      cohorts,
      defaultCohort: cohorts[0]?.code ?? null,
    },
    {
      headers: {
        'Cache-Control': cacheControl,
      },
    },
  );
}
