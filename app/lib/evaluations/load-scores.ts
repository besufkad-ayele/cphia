import type { SupabaseClient } from '@supabase/supabase-js';
import { volunteerScore, type Score } from '@/app/lib/evaluations/score';

type Row = Record<string, unknown>;

/** Reads every row, 1,000 at a time (Supabase's page limit). */
async function all(build: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>) {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export type ScoredVolunteer = {
  id: string;
  registrationId: string;
  name: string;
  sector: string | null;
  status: string;
  team: string | null;
  days: number;
  rated: number;
} & Score;

/** Scores for every registration, or just the ones in `ids`. */
export async function loadScores(db: SupabaseClient, ids?: string[]): Promise<ScoredVolunteer[]> {
  // every row of a table (optionally just these people), in pages
  const read = (table: string, columns: string, key: string, order = 'id') =>
    all((from, to) => {
      const q = db.from(table).select(columns);
      return (ids ? q.in(key, ids) : q).order(order).range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>;
    });
  const [people, interviews, marks, evals, enrollments, members] = await Promise.all([
    read('registrations', 'id, registration_id, first_name, middle_name, last_name, sector, review_status', 'id'),
    read('ops_interviews', 'registration_id, score, status', 'registration_id'),
    read('ops_attendance', 'registration_id, status', 'registration_id'),
    read('ops_evaluations', 'registration_id, punctual, tasks, teamwork, guests', 'registration_id'),
    read('training_enrollments', 'registration_id, completed_at', 'registration_id'),
    read('ops_team_members', 'registration_id, ops_teams(name)', 'registration_id'),
  ]);

  const group = (rows: Row[]) => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const k = r.registration_id as string;
      const list = m.get(k);
      if (list) list.push(r);
      else m.set(k, [r]);
    }
    return m;
  };
  const byInterview = new Map(interviews.filter((r) => r.status === 'done').map((r) => [r.registration_id as string, Number(r.score)]));
  const byMarks = group(marks);
  const byEvals = group(evals);
  const byCourses = group(enrollments.filter((r) => r.registration_id));
  const byTeam = new Map(members.map((r) => [r.registration_id as string, (r.ops_teams as { name?: string } | null)?.name ?? null]));

  return people.map((p) => {
    const id = p.id as string;
    const m = byMarks.get(id) ?? [];
    const e = byEvals.get(id) ?? [];
    const c = byCourses.get(id) ?? [];
    const count = (s: string) => m.filter((x) => x.status === s).length;
    const ratingSum = e.reduce((sum, r) => sum + Number(r.punctual) + Number(r.tasks) + Number(r.teamwork) + Number(r.guests), 0);
    const present = count('present');
    const late = count('late');
    const score = volunteerScore({
      interview: byInterview.get(id) ?? null,
      scheduled: present + late + count('absent'),
      present,
      late,
      ratingAverage: e.length ? ratingSum / e.length / 4 : null,
      trainingAssigned: c.length,
      trainingDone: c.filter((x) => x.completed_at).length,
    });
    return {
      id,
      registrationId: p.registration_id as string,
      name: [p.first_name, p.middle_name, p.last_name].filter(Boolean).join(' '),
      sector: (p.sector as string) ?? null,
      status: p.review_status as string,
      team: byTeam.get(id) ?? null,
      days: present + late,
      rated: e.length,
      ...score,
    };
  });
}
