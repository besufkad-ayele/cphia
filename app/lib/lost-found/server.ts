import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveUploadMime, MAX_IMAGE_OUTPUT_BYTES } from '@/app/lib/uploads';
import type { AdminSession } from '@/app/lib/admin/session';
import { isMissingTable } from '@/app/lib/admin/guard';
import { supervisedTeamIds } from '@/app/lib/admin/team-scope';

export async function activeLostFoundTeamForCohort(supabase: SupabaseClient, cohortId: string) {
  const { data, error } = await supabase
    .from('ops_teams')
    .select('id, cohort_id')
    .eq('cohort_id', cohortId)
    .eq('is_lost_and_found', true)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function accessibleLostFoundTeamIds(
  supabase: SupabaseClient,
  session: Pick<AdminSession, 'id' | 'role' | 'roleKey'>,
) {
  let query = supabase
    .from('ops_teams')
    .select('id')
    .eq('is_lost_and_found', true)
    .eq('status', 'active');

  if (session.role !== 'super_admin') {
    const assignedTeamIds = await supervisedTeamIds(supabase, session);
    if (!assignedTeamIds?.length) return [];
    query = query.in('id', assignedTeamIds);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((team) => team.id as string);
}

export function isOwnedLostFoundPhotoPath(path: string, ownerType: 'portal' | 'admin', ownerId: string) {
  const prefix = ownerType === 'portal'
    ? `lost-found/portal/${ownerId}/`
    : `lost-found/admin/${ownerId}/`;
  if (!path.startsWith(prefix)) return false;
  const filename = path.slice(prefix.length);
  return /^[0-9a-f-]{36}\.jpg$/i.test(filename);
}

export async function isValidLostFoundPhoto(supabase: SupabaseClient, path: string) {
  const { data, error } = await supabase.storage.from('volunteer-photos').download(path);
  if (error) {
    if ('statusCode' in error && error.statusCode === '404') return false;
    throw error;
  }
  if (!data || data.size <= 0 || data.size > MAX_IMAGE_OUTPUT_BYTES) return false;

  const bytes = new Uint8Array(await data.arrayBuffer());
  const resolved = resolveUploadMime({ name: path, type: data.type }, bytes, { imagesOnly: true });
  return !('error' in resolved) && resolved.mime === 'image/jpeg';
}

export function lostFoundErrorResponse(error: unknown, event: string, code: string) {
  if (
    error &&
    typeof error === 'object' &&
    isMissingTable(error as { code?: string; message?: string })
  ) {
    return NextResponse.json(
      { error: 'MIGRATION_REQUIRED', message: 'Apply supabase/migrations/029_lost_and_found.sql, then reload this page.' },
      { status: 503 },
    );
  }
  console.error(event, error);
  return NextResponse.json({ error: code }, { status: 500 });
}
