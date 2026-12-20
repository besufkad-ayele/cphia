import { revalidatePath } from 'next/cache';
import { isMissingTable } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

const SETTING_KEY = 'registration_open';

/**
 * Optional env kill-switch / force.
 * - unset → use desk / cohort settings
 * - false/0/off → force closed
 * - true/1/on → force open (any cohort that exists)
 */
export function registrationOpenEnvOverride(): boolean | null {
  const raw = process.env.NEXT_PUBLIC_REGISTRATION_OPEN;
  if (raw == null || raw === '') return null;
  if (/^(0|false|no|off)$/i.test(raw.trim())) return false;
  if (/^(1|true|yes|on)$/i.test(raw.trim())) return true;
  return null;
}

/** @deprecated Prefer getRegistrationOpen() */
export function isRegistrationOpen() {
  const override = registrationOpenEnvOverride();
  if (override != null) return override;
  return true;
}

function readBooleanJson(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 'false') return value === 'true';
  if (value && typeof value === 'object' && 'open' in (value as object)) {
    return Boolean((value as { open?: unknown }).open);
  }
  return null;
}

export type OpenCohort = {
  id: string;
  code: string;
  name: string;
};

async function loadOpenCohorts(): Promise<OpenCohort[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('ops_cohorts')
    .select('id, code, name, registration_open')
    .eq('registration_open', true)
    .order('code');

  if (error) {
    if (isMissingTable(error)) return [];
    console.error('open_cohorts_read_error', error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    code: row.code as string,
    name: (row.name as string) || (row.code as string),
  }));
}

/**
 * Live registration gate for /register and POST /api/register.
 * Env override wins when set; otherwise any cohort with registration_open,
 * falling back to the legacy global desk setting when the column is missing.
 */
export async function getRegistrationOpen(options?: {
  cohortCode?: string | null;
}): Promise<boolean> {
  const override = registrationOpenEnvOverride();
  if (override != null) return override;

  const code = options?.cohortCode?.trim();
  try {
    const supabase = getSupabaseAdmin();

    if (code) {
      const { data, error } = await supabase
        .from('ops_cohorts')
        .select('registration_open')
        .eq('code', code)
        .maybeSingle();
      if (!error && data && typeof data.registration_open === 'boolean') {
        return data.registration_open;
      }
      if (error && !isMissingTable(error) && !/registration_open/i.test(error.message || '')) {
        console.error('registration_open_cohort_error', error);
      }
    }

    const openCohorts = await loadOpenCohorts();
    if (openCohorts.length > 0) return true;

    // With events set up, the per-event switches decide: all closed means closed.
    const { count } = await supabase.from('ops_cohorts').select('id', { count: 'exact', head: true });
    if ((count ?? 0) > 0) return false;

    // Legacy global desk setting, for a desk with no events yet.
    const { data, error } = await supabase
      .from('ops_desk_settings')
      .select('value')
      .eq('key', SETTING_KEY)
      .maybeSingle();

    if (error) {
      if (isMissingTable(error)) return true;
      console.error('registration_open_read_error', error);
      return true;
    }

    const parsed = readBooleanJson(data?.value);
    return parsed == null ? false : parsed;
  } catch (error) {
    console.error('registration_open_read_failed', error);
    return true;
  }
}

export async function getOpenRegistrationCohorts(): Promise<OpenCohort[]> {
  const override = registrationOpenEnvOverride();
  if (override === false) return [];

  try {
    const supabase = getSupabaseAdmin();
    if (override === true) {
      const { data, error } = await supabase.from('ops_cohorts').select('id, code, name').order('code');
      if (error) {
        if (isMissingTable(error)) return [];
        console.error('cohorts_list_error', error);
        return [];
      }
      return (data ?? []).map((row) => ({
        id: row.id as string,
        code: row.code as string,
        name: (row.name as string) || (row.code as string),
      }));
    }
    return await loadOpenCohorts();
  } catch (error) {
    console.error('open_cohorts_failed', error);
    return [];
  }
}

/** Resolve the cohort code public registration should use. */
export async function resolveOpenCohortCode(preferred?: string | null): Promise<string | null> {
  const cohorts = await getOpenRegistrationCohorts();
  if (!cohorts.length) return null;
  if (preferred) {
    const hit = cohorts.find((c) => c.code === preferred || c.id === preferred);
    if (hit) return hit.code;
  }
  return cohorts[0]?.code ?? null;
}

export async function setRegistrationOpen(options: {
  open: boolean;
  updatedBy: string | null;
  cohortId?: string | null;
  cohortCode?: string | null;
}): Promise<{ open: boolean; cohortId?: string; cohortCode?: string }> {
  const supabase = getSupabaseAdmin();

  if (options.cohortId || options.cohortCode) {
    let query = supabase.from('ops_cohorts').update({ registration_open: options.open });
    if (options.cohortId) query = query.eq('id', options.cohortId);
    else query = query.eq('code', options.cohortCode as string);

    const { data, error } = await query.select('id, code').maybeSingle();
    if (error) throw error;
    revalidatePath('/api/registration-open');
    return {
      open: options.open,
      cohortId: data?.id as string | undefined,
      cohortCode: data?.code as string | undefined,
    };
  }

  // Legacy: toggle all cohorts + desk setting when no cohort specified.
  const { error: deskError } = await supabase.from('ops_desk_settings').upsert(
    {
      key: SETTING_KEY,
      value: options.open,
      updated_at: new Date().toISOString(),
      updated_by: options.updatedBy,
    },
    { onConflict: 'key' },
  );
  if (deskError) throw deskError;

  await supabase.from('ops_cohorts').update({ registration_open: options.open });

  revalidatePath('/api/registration-open');
  return { open: options.open };
}
