import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logActivity } from '@/app/lib/admin/activity';
import { messageForRegisterCode } from '@/app/lib/registration-errors';
import { getRegistrationOpen, resolveOpenCohortCode } from '@/app/lib/registration-open';
import { emailSchema, phoneSchema } from '@cphia/shared/schemas';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

const enrollSchema = z.object({
  registrationId: z.string().trim().min(3).max(40),
  email: emailSchema,
  phone: phoneSchema,
  cohort: z.string().trim().min(1).max(40).optional().or(z.literal('')),
});

function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json(
    {
      error,
      message: messageForRegisterCode(error),
      ...extra,
    },
    { status },
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = enrollSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('INVALID_INPUT', 400, { details: parsed.error.flatten() });
    }

    const cohortCode = await resolveOpenCohortCode(parsed.data.cohort || null);
    if (!cohortCode) return jsonError('NO_OPEN_COHORT', 403);
    if (!(await getRegistrationOpen({ cohortCode }))) {
      return jsonError('REGISTRATION_CLOSED', 403);
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc('enroll_volunteer_in_cohort', {
      payload: {
        registration_id: parsed.data.registrationId,
        email: parsed.data.email,
        phone: parsed.data.phone,
        cohort: cohortCode,
      },
    });

    if (error) {
      console.error('enroll_rpc_error', error);
      return jsonError('REGISTRATION_FAILED', 500, { details: error.message });
    }

    const result = data as {
      error?: string;
      registrationId?: string;
      id?: string;
      enrolled?: boolean;
      cohort?: string;
    } | null;

    if (result?.error) {
      const status =
        result.error === 'REGISTRATION_CLOSED' || result.error === 'UNKNOWN_COHORT' || result.error === 'NO_OPEN_COHORT'
          ? 403
          : result.error === 'ALREADY_ENROLLED' || result.error === 'IDENTITY_MISMATCH'
            ? 409
            : 400;
      return jsonError(result.error, status, {
        registrationId: result.registrationId,
      });
    }

    if (!result?.registrationId) {
      return jsonError('REGISTRATION_FAILED', 500);
    }

    await logActivity({
      actorName: 'Pool enrollment',
      actorEmail: parsed.data.email,
      action: 'registration.enroll',
      summary: `${parsed.data.registrationId} enrolled into cohort ${cohortCode}`,
      entityType: 'registration',
      entityId: result.registrationId,
      metadata: { cohort: cohortCode, registrationId: result.registrationId },
      request,
    });

    return NextResponse.json(
      {
        registrationId: result.registrationId,
        enrolled: true,
        cohort: result.cohort || cohortCode,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('enroll_error', error);
    return jsonError('REGISTRATION_FAILED', 500);
  }
}
