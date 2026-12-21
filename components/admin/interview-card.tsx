'use client';

import { useEffect, useState } from 'react';
import { AVAILABILITY_PERIODS, INTERVIEW_SECTIONS, PASS_MARK, type InterviewAnswers } from '@/app/lib/interviews/guide';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Interview = {
  status: 'assigned' | 'done';
  score: number | null;
  notes: string;
  answers: Partial<InterviewAnswers>;
  interviewer: string | null;
  interviewedAt: string | null;
};

/** The interview write-up, on the page where the desk approves. Hidden for desk roles without interviews. */
export function InterviewCard({ registrationId }: { registrationId: string }) {
  const [interview, setInterview] = useState<Interview | null>(null);

  useEffect(() => {
    fetch(`/api/admin/interviews?registration=${registrationId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => setInterview(p?.item?.interview ?? null))
      .catch(() => setInterview(null));
  }, [registrationId]);

  if (!interview) return null;
  if (interview.status !== 'done') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Interview</CardTitle>
          <CardDescription>Waiting{interview.interviewer ? ` with ${interview.interviewer}` : ''}. Not scored yet.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { sections = {}, training, period } = interview.answers;
  const score = interview.score ?? 0;
  const verdict = training === 'no' ? 'Not eligible: can’t attend training' : score >= PASS_MARK ? 'Pass' : 'Below the pass mark';
  return (
    <Card>
      <CardHeader>
        <CardTitle>Interview</CardTitle>
        <CardDescription>
          <span className="text-2xl font-semibold tabular-nums text-foreground">{score}</span>/100 · {verdict}
          {interview.interviewer ? ` · by ${interview.interviewer}` : ''}
          {interview.interviewedAt ? ` · ${interview.interviewedAt.slice(0, 10)}` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm">
        {INTERVIEW_SECTIONS.map((section) => {
          const entry = sections[section.key];
          return (
            <div key={section.key} className="grid gap-0.5 rounded-lg border border-white/10 px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{section.title}</span>
                <span className="tabular-nums">{entry?.score ?? '–'}/{section.max}</span>
              </div>
              {entry?.note ? <span className="text-muted-foreground">{entry.note}</span> : null}
            </div>
          );
        })}
        <p className="m-0 text-muted-foreground">
          Training: {training ?? 'not recorded'}
          {period && AVAILABILITY_PERIODS.includes(period) ? ` · availability period ${period}` : ''}
        </p>
        {interview.notes ? <p className="m-0">{interview.notes}</p> : null}
      </CardContent>
    </Card>
  );
}
