import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { emailSchema, phoneSchema } from '@cphia/shared/schemas';
import {
  normalizePhoneDigits,
  setPortalSessionCookie,
  signPortalJwt,
} from '@/app/lib/portal/session';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

const loginSchema = z.object({
  email: emailSchema,
  phone: phoneSchema,
  registrationId: z.string().trim().min(3).max(40),
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', message: 'Enter email, phone, and registration ID.' },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('registrations')
      .select('id, registration_id, email, phone, first_name, middle_name, last_name')
      .eq('registration_id', parsed.data.registrationId)
      .maybeSingle();
    if (error) {
      console.error('portal_login_error', error);
      return NextResponse.json({ error: 'LOGIN_FAILED' }, { status: 500 });
    }

    const phoneOk =
      data
      && normalizePhoneDigits(data.phone || '') === normalizePhoneDigits(parsed.data.phone);
    const emailOk = data && String(data.email || '').toLowerCase() === parsed.data.email.toLowerCase();

    if (!data || !phoneOk || !emailOk) {
      return NextResponse.json(
        { error: 'IDENTITY_MISMATCH', message: 'Email, phone, and registration ID do not match.' },
        { status: 401 },
      );
    }

    const fullName = [data.first_name, data.middle_name, data.last_name].filter(Boolean).join(' ').trim();
    const token = await signPortalJwt({
      registrationUuid: data.id,
      registrationId: data.registration_id,
      email: data.email,
      fullName: fullName || 'Volunteer',
    });

    const response = NextResponse.json({
      ok: true,
      registrationId: data.registration_id,
      fullName: fullName || 'Volunteer',
    });
    setPortalSessionCookie(response, token);
    return response;
  } catch (error) {
    console.error('portal_login_failed', error);
    return NextResponse.json({ error: 'LOGIN_FAILED' }, { status: 500 });
  }
}
