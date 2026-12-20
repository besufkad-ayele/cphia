/**
 * The private volunteer score, 0 to 100, for desk decisions (zone captains,
 * reserves, certificates). Never shown to volunteers.
 *
 * It starts from the interview and moves toward real performance as days on duty
 * add up: with n scheduled days, performance counts n / (n + 3) of the main part. Training
 * is a small, fixed share. Missing parts are left out and the rest rescaled, so
 * nobody loses points for something that hasn't happened yet.
 */
export const TRAINING_WEIGHT = 0.1;
export const SETTLE_DAYS = 3;

export type ScoreInput = {
  interview: number | null; // 0..100
  scheduled: number; // shifts with any mark, excused ones excluded
  present: number;
  late: number;
  ratingAverage: number | null; // 1..4
  trainingAssigned: number;
  trainingDone: number;
};

export type Score = {
  score: number | null;
  confidence: 'none' | 'interview only' | 'attendance only' | 'early' | 'solid';
  parts: { interview: number | null; reliability: number | null; rating: number | null; training: number | null };
  performanceShare: number; // 0..1, how much of the main part comes from the event
};

const round = (n: number) => Math.round(n);

export function volunteerScore(input: ScoreInput): Score {
  // absences are evidence too, so every scheduled day counts toward settling
  const days = input.scheduled;
  const reliability = input.scheduled > 0 ? ((input.present + 0.5 * input.late) / input.scheduled) * 100 : null;
  const rating = input.ratingAverage != null ? ((input.ratingAverage - 1) / 3) * 100 : null;
  const training = input.trainingAssigned > 0 ? (input.trainingDone / input.trainingAssigned) * 100 : null;

  const performanceParts = [reliability, rating].filter((v): v is number => v != null);
  const performance = performanceParts.length ? performanceParts.reduce((a, b) => a + b, 0) / performanceParts.length : null;

  let main: number | null = null;
  let share = 0;
  if (performance != null && input.interview != null) {
    share = days / (days + SETTLE_DAYS);
    main = (1 - share) * input.interview + share * performance;
  } else if (performance != null) {
    share = 1;
    main = performance;
  } else if (input.interview != null) {
    main = input.interview;
  }

  let score: number | null = null;
  if (main != null && training != null) score = (1 - TRAINING_WEIGHT) * main + TRAINING_WEIGHT * training;
  else if (main != null) score = main;
  else if (training != null) score = null; // training alone says too little

  const confidence: Score['confidence'] =
    score == null
      ? 'none'
      : performance == null
        ? 'interview only'
        : rating == null && input.interview == null
          ? 'attendance only' // showing up says a lot, but not how well
          : days < SETTLE_DAYS
            ? 'early'
            : 'solid';

  return {
    score: score == null ? null : round(score),
    confidence,
    parts: {
      interview: input.interview,
      reliability: reliability == null ? null : round(reliability),
      rating: rating == null ? null : round(rating),
      training: training == null ? null : round(training),
    },
    performanceShare: Math.round(share * 100) / 100,
  };
}
