import { NextResponse } from 'next/server';
import { getRegistrationOpen, registrationOpenEnvOverride } from '@/app/lib/registration-open';

export const runtime = 'nodejs';

/** Public: whether /register accepts new applications. */
export async function GET() {
  const open = await getRegistrationOpen();
  const envOverride = registrationOpenEnvOverride();
  const source = envOverride == null ? 'desk' : 'env';
  // Env lock rarely changes (deploy); desk toggle should flip within ~1 minute.
  const cacheControl =
    source === 'env'
      ? 'public, s-maxage=86400, stale-while-revalidate=604800'
      : 'public, s-maxage=60, stale-while-revalidate=300';

  return NextResponse.json(
    { open, source },
    {
      headers: {
        'Cache-Control': cacheControl,
      },
    },
  );
}
