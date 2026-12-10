import { SignJWT, jwtVerify } from 'jose';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export const PORTAL_SESSION_COOKIE = 'cphia_portal_session';
export const PORTAL_SESSION_MAX_AGE = 60 * 60 * 24 * 7;

export type PortalSession = {
  registrationUuid: string;
  registrationId: string;
  email: string;
  fullName: string;
};

function getJwtSecret() {
  const secret =
    process.env.PORTAL_SESSION_SECRET?.trim()
    || process.env.ADMIN_SESSION_SECRET?.trim();
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

export async function signPortalJwt(session: PortalSession): Promise<string> {
  const secret = getJwtSecret();
  if (!secret) throw new Error('MISSING_PORTAL_SESSION_SECRET');

  return new SignJWT({
    registrationId: session.registrationId,
    email: session.email,
    fullName: session.fullName,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(session.registrationUuid)
    .setIssuedAt()
    .setExpirationTime(`${PORTAL_SESSION_MAX_AGE}s`)
    .sign(secret);
}

export async function verifyPortalJwt(token: string | undefined): Promise<PortalSession | null> {
  const secret = getJwtSecret();
  if (!secret || !token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    const registrationUuid = typeof payload.sub === 'string' ? payload.sub : '';
    const registrationId = typeof payload.registrationId === 'string' ? payload.registrationId : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const fullName = typeof payload.fullName === 'string' ? payload.fullName : 'Volunteer';
    if (!registrationUuid || !registrationId || !email) return null;
    return { registrationUuid, registrationId, email, fullName };
  } catch {
    return null;
  }
}

export function portalUnauthorized() {
  return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
}

export async function verifyPortalSession(request: NextRequest): Promise<PortalSession | null> {
  const token = request.cookies.get(PORTAL_SESSION_COOKIE)?.value;
  return verifyPortalJwt(token);
}

export function setPortalSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(PORTAL_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: PORTAL_SESSION_MAX_AGE,
  });
}

export function clearPortalSessionCookie(response: NextResponse) {
  response.cookies.set(PORTAL_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export function normalizePhoneDigits(raw: string) {
  return raw.replace(/[^0-9]/g, '');
}
