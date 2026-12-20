'use client';

import { useEffect, useState } from 'react';
import { CRITERIA, ratingTotal, type Ratings } from '@/app/lib/evaluations/points';
import type { Score } from '@/app/lib/evaluations/score';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Record = {
  summary: { days: number; late: number; absent: number; rated: number; average: number | null; points: number };
  evaluations: Array<{ shift: string; date: string; by: string; ratings: Ratings; note: string }>;
};

/** Days on duty, points and every daily evaluation, for the desk. */
export function ServiceCard({ registrationId }: { registrationId: string }) {
  const [record, setRecord] = useState<Record | null>(null);
  const [score, setScore] = useState<Score | null>(null);

  useEffect(() => {
    fetch(`/api/admin/evaluations?registration=${registrationId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setRecord)
      .catch(() => setRecord(null));
    // private score: only desk roles that can update volunteers get it
    fetch(`/api/admin/scores?registration=${registrationId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => setScore(p?.score ?? null))
      .catch(() => setScore(null));
  }, [registrationId]);

  if (!record) return null;
  const { summary, evaluations } = record;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Service record</CardTitle>
        <CardDescription>
          {summary.points} points · {summary.days} day{summary.days === 1 ? '' : 's'} on duty
          {summary.late ? ` (${summary.late} late)` : ''}
          {summary.absent ? ` · ${summary.absent} absent` : ''}
          {summary.average != null ? ` · average rating ${summary.average}/4 over ${summary.rated} evaluation${summary.rated === 1 ? '' : 's'}` : ' · not rated yet'}
        </CardDescription>
      </CardHeader>
      {score?.score != null ? (
        <CardContent className="pb-0">
          <p className="m-0 text-sm">
            <span className="text-2xl font-semibold tabular-nums">{score.score}</span>
            <span className="text-muted-foreground">/100 private score · {score.confidence}</span>
          </p>
          <p className="m-0 text-xs text-muted-foreground">
            Interview {score.parts.interview ?? '–'} · attendance {score.parts.reliability ?? '–'} · ratings {score.parts.rating ?? '–'} · training{' '}
            {score.parts.training ?? '–'} · the event counts for {Math.round(score.performanceShare * 100)}% so far
          </p>
        </CardContent>
      ) : null}
      {evaluations.length ? (
        <CardContent className="grid gap-2">
          {evaluations.map((e, i) => (
            <div key={i} className="grid gap-1 rounded-lg border border-white/10 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{e.date} · {e.shift}</span>
                <span className="font-semibold">{ratingTotal(e.ratings)}/16</span>
              </div>
              <span className="text-xs text-muted-foreground">
                {CRITERIA.map((c) => `${c.label} ${e.ratings[c.key]}`).join(' · ')}{e.by ? ` · by ${e.by}` : ''}
              </span>
              {e.note ? <span>{e.note}</span> : null}
            </div>
          ))}
        </CardContent>
      ) : null}
    </Card>
  );
}
