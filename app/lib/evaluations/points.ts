/** Daily evaluation: four quick ratings from 1 (poor) to 4 (excellent). */
export const CRITERIA = [
  { key: 'punctual', label: 'On time', hint: 'Arrived on time and stayed at the post until relieved' },
  { key: 'tasks', label: 'Did the job', hint: 'Did the assigned tasks without being chased' },
  { key: 'teamwork', label: 'Teamwork', hint: 'Helped teammates and followed instructions' },
  { key: 'guests', label: 'With guests', hint: 'Polite, patient and helpful with guests and the public' },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]['key'];
export type Ratings = Record<CriterionKey, number>;

/** Points for one day: showing up, plus the day's rating total (4 to 16). */
export const POINTS = { present: 10, late: 5 } as const;

export function validRatings(input: Partial<Record<string, unknown>>): Ratings | null {
  const out = {} as Ratings;
  for (const { key } of CRITERIA) {
    const v = Number(input[key]);
    if (!Number.isInteger(v) || v < 1 || v > 4) return null;
    out[key] = v;
  }
  return out;
}

export function ratingTotal(r: Ratings) {
  return CRITERIA.reduce((sum, { key }) => sum + r[key], 0);
}

/** A person's service record from their attendance marks and evaluations. */
export function serviceSummary(
  marks: Array<{ status: string }>,
  evaluations: Array<Ratings>,
) {
  const present = marks.filter((m) => m.status === 'present').length;
  const late = marks.filter((m) => m.status === 'late').length;
  const ratingPoints = evaluations.reduce((sum, r) => sum + ratingTotal(r), 0);
  const average = evaluations.length ? ratingPoints / evaluations.length / CRITERIA.length : null;
  return {
    days: present + late,
    present,
    late,
    absent: marks.filter((m) => m.status === 'absent').length,
    rated: evaluations.length,
    /** average rating out of 4, or null before the first evaluation */
    average: average == null ? null : Math.round(average * 10) / 10,
    points: present * POINTS.present + late * POINTS.late + ratingPoints,
  };
}
