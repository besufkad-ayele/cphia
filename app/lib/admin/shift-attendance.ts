import type { SupabaseClient } from '@supabase/supabase-js';
import { chunks, readAll } from '../supabase/read-all';

/**
 * Adds each shift's attendance as `ops_attendance`, read page by page. Embedding
 * `ops_attendance(...)` in the shift query is cut at 1,000 rows per shift without an error.
 */
export async function withAttendance<S extends { id: string }, M = Record<string, unknown>>(
  supabase: SupabaseClient,
  shifts: S[],
  columns: string,
) {
  const byShift = new Map<string, M[]>();
  for (const group of chunks(shifts.map((s) => s.id))) {
    const { data, error } = await readAll<M & { shift_id: string }>((from, to) =>
      supabase
        .from('ops_attendance')
        .select('shift_id, ' + columns)
        .in('shift_id', group)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: (M & { shift_id: string })[] | null; error: unknown }>,
    );
    if (error) return { data: null, error };
    for (const row of data) {
      if (!byShift.has(row.shift_id)) byShift.set(row.shift_id, []);
      byShift.get(row.shift_id)!.push(row);
    }
  }
  return {
    data: shifts.map((s) => ({ ...s, ops_attendance: byShift.get(s.id) ?? [] })),
    error: null,
  };
}
