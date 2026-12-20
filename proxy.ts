import { isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminJwt } from '@/app/lib/admin/session';

/**
 * Auth gate for admin HTML only. APIs enforce session in route handlers —
 * keeping Proxy off /api/admin avoids an extra origin hop on every poll.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === '/admin/login') {
    return NextResponse.next();
  }

  const session = await verifyAdminJwt(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
  if (!session) {
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  if (isTeamScopedLead(session) && pathname !== '/leadership') {
    const destination = new URL('/leadership', request.url);
    if (pathname === '/admin/alerts') {
      destination.searchParams.set('view', 'alerts');
      if (request.nextUrl.searchParams.get('private') === '1') destination.searchParams.set('private', '1');
    }
    if (pathname === '/admin/courses') destination.searchParams.set('view', 'courses');
    if (pathname === '/admin/interviews') destination.searchParams.set('view', 'interviews');
    if (pathname === '/admin/attendance') destination.searchParams.set('view', 'attendance');
    if (pathname === '/admin/attendance/evaluation') destination.searchParams.set('view', 'evaluation');
    if (pathname === '/admin/floor') destination.searchParams.set('tab', request.nextUrl.searchParams.get('tab') === 'checks' ? 'checks' : 'map');
    return NextResponse.redirect(destination);
  }
  if (pathname === '/leadership' && !isTeamScopedLead(session)) {
    return NextResponse.redirect(new URL('/admin', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/leadership', '/admin', '/admin/:path*'],
};
