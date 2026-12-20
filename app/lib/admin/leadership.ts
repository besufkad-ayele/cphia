import type { SupabaseClient } from '@supabase/supabase-js';

export type Assignment = {
  team_id: string;
  registration_id: string;
  admin_id: string;
  captain_id: string | null;
  captain_name?: string | null;
};

export async function assignments(db: SupabaseClient, filter: { admin_id: string } | { registration_id: string } | null) {
  const rows: Assignment[] = [];
  for (;;) {
    let q = db.from('leadership_scope').select('team_id,registration_id,admin_id,captain_id,captain_name');
    if (filter) q = q.match(filter);
    const { data, error } = await q.order('team_id').order('registration_id').order('admin_id')
      .range(rows.length, rows.length + 499);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}

export function assignmentIndex(rows: Assignment[]) {
  const keys = new Set<string>();
  for (const row of rows) {
    keys.add(row.team_id + ':v:' + row.registration_id);
    if (row.captain_id) keys.add(row.team_id + ':a:' + row.captain_id);
  }
  return keys;
}
