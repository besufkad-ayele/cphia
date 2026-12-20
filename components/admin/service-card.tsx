'use client';

import { useEffect, useState } from 'react';
import { CRITERIA, ratingTotal, type Ratings } from '@/app/lib/evaluations/points';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Record = {
  summary: { days: number; late: number; absent: number; rated: number; average: number | null; points: number };
  evaluations: Array<{ shift: string; date: string; by: string; ratings: Ratings; note: string }>;
};

/** Days on duty, points and every daily evaluation, for the desk. */
export function ServiceCard({ registrationId }: { registrationId: string }) {
  const [record, setRecord] = useState<Record | null>(null);

  useEffect(() => {
    fetch(`/api/admin/evaluations?registration=${registrationId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setRecord)
      .catch(() => setRecord(null));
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
