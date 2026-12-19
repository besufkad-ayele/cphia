import { loginLimit } from '@/app/lib/login-limit';
import { limitedBody } from '@/app/lib/request-body';
import { captainRoleConflict, isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { createDeviceSession } from '@/app/lib/admin/device-sessions';
import { cleanPermissions, defaultPermissions, firstAllowedAdminHref } from '@/app/lib/admin/permissions';
import { getSessionSecret, setAdminCookie, signAdminJwt } from '@/app/lib/admin/session';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site')
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  if (!getSessionSecret()) {
    return NextResponse.json({ error: 'MISCONFIGURED' }, { status: 500 });
  }

  const payload = await limitedBody(request, 32 * 1024).catch(() => undefined);
  if (payload === null) return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 413 });
  const formData = await payload?.formData().catch(() => null);
  if (!formData) return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) {
    return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
  }

  try {
    const limit = await loginLimit('admin', email);
    if (limit) return limit;
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc('verify_admin_login', {
      p_email: email,
      p_password: password,
    });

    if (error) {
      console.error('admin_login_rpc_error', error);
      return NextResponse.json({ error: 'LOGIN_UNAVAILABLE' }, { status: 503 });
    }

    const admin = Array.isArray(data) ? data[0] : data;
    if (!admin?.id || admin.status !== 'active') {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
    }

    const role = admin.role === 'super_admin' ? 'super_admin' : 'admin';
    const roleKey = typeof admin.role_key === 'string' && admin.role_key ? admin.role_key : role;
    if (await captainRoleConflict(supabase, { id: admin.id, role, roleKey }))
      return NextResponse.json({ error: 'CAPTAIN_ROLE_CONFLICT' }, { status: 403 });
    const stored = cleanPermissions(admin.permissions);
    const sessionVersion =
      typeof admin.session_version === 'number' && Number.isFinite(admin.session_version)
        ? Math.max(0, Math.floor(admin.session_version))
        : 0;
    const deviceSessionId = await createDeviceSession({ adminId: admin.id, request });
    if (!deviceSessionId) return NextResponse.json({ error: 'LOGIN_UNAVAILABLE' }, { status: 503 });
    const session = {
      id: admin.id,
      email: admin.email,
      role,
      fullName: admin.full_name || 'Admin',
      roleKey,
      permissions: role === 'super_admin' ? defaultPermissions('super_admin') : stored,
      sessionVersion,
      sessionId: deviceSessionId,
    } as const;
    const token = await signAdminJwt(session);
    await logActivity({
      actor: session,
      action: 'auth.login',
      summary: `${session.fullName} signed in`,
      entityType: 'admin',
      entityId: session.id,
      metadata: { deviceSessionId },
      request,
    });
    const response = NextResponse.json({
      ok: true,
      redirectTo: isTeamScopedLead(session) ? '/leadership' : firstAllowedAdminHref(session) || '/admin',
      admin: { email: admin.email, role: admin.role, fullName: admin.full_name },
    });
    setAdminCookie(response, token);
    return response;
  } catch (error) {
    console.error('admin_login_error', error);
    return NextResponse.json({ error: 'LOGIN_UNAVAILABLE' }, { status: 503 });
  }
}
