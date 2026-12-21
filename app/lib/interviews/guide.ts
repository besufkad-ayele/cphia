/**
 * The COP32 oral interview, in four sections that add up to 100.
 * Built from the volunteer management team's question sheet (Q1, Q4, Q5, Q11, Q12)
 * plus open questions that show character, and a section on languages and skills.
 * Pass is 60 or more, the team's line.
 */
export const PASS_MARK = 60;

export const INTERVIEW_SECTIONS = [
  {
    key: 'intro',
    title: 'Introduction and motivation',
    max: 25,
    lookFor: 'Clear, organised answer; a real personal reason (not only a certificate or money); one strength with an example.',
    questions: [
      'Introduce yourself briefly. Why do you want to volunteer, and why are you a good fit?',
      'Tell me about a time you helped someone you did not know. What did you do?',
    ],
  },
  {
    key: 'availability',
    title: 'Availability and commitment',
    max: 15,
    lookFor: 'A clear yes to training and flexible hours. A no means they are not eligible.',
    questions: [
      'If selected, will you attend the mandatory training, take part in simulations and work flexible hours?',
      'Which period can you volunteer? A) Oct to Nov 2026, B) Jan to Feb 2027, C) Jun to Jul 2027, D) all of them.',
    ],
  },
  {
    key: 'character',
    title: 'Character and judgement',
    max: 35,
    lookFor: 'Stays calm, honest about mistakes, solves the problem or finds who can, respectful about every group.',
    questions: [
      'Two supervisors give you different instructions. What do you do?',
      'A guest complains about a service. How do you listen and respond?',
      'Tell me about a mistake you made and what you did about it.',
      'Describe a time you worked with people very different from you. How did it go?',
    ],
  },
  {
    key: 'skills',
    title: 'Languages and special skills',
    max: 25,
    lookFor: 'Languages they can actually use (ask a short question in one), plus useful skills such as first aid, driving, IT, photo or video, sign language.',
    questions: [
      'Which languages can you speak? Answer this one in your strongest language other than Amharic.',
      'Any special skills we should know about? First aid, driving, computers, photography, sign language, event work?',
    ],
  },
] as const;

export type SectionKey = (typeof INTERVIEW_SECTIONS)[number]['key'];
export const AVAILABILITY_PERIODS = ['A', 'B', 'C', 'D'] as const;

export type InterviewAnswers = {
  sections: Partial<Record<SectionKey, { score: number; note: string }>>;
  training: 'yes' | 'no' | null;
  period: (typeof AVAILABILITY_PERIODS)[number] | null;
};

/** Checks a submitted sheet and returns the total, or a reason it can't be saved. */
export function scoreSheet(input: unknown): { ok: true; answers: InterviewAnswers; total: number } | { ok: false; message: string } {
  const raw = (input ?? {}) as Partial<InterviewAnswers>;
  const sections: InterviewAnswers['sections'] = {};
  let total = 0;
  for (const section of INTERVIEW_SECTIONS) {
    const entry = raw.sections?.[section.key];
    const score = Number(entry?.score);
    if (!Number.isInteger(score) || score < 0 || score > section.max) {
      return { ok: false, message: `${section.title}: give a whole number from 0 to ${section.max}.` };
    }
    sections[section.key] = { score, note: String(entry?.note ?? '').trim().slice(0, 1500) };
    total += score;
  }
  const training = raw.training === 'yes' || raw.training === 'no' ? raw.training : null;
  if (!training) return { ok: false, message: 'Record whether they will attend the mandatory training.' };
  const period = AVAILABILITY_PERIODS.includes(raw.period as never) ? (raw.period as InterviewAnswers['period']) : null;
  return { ok: true, answers: { sections, training, period }, total };
}
