'use client';
import { useEffect, useState } from 'react';
import { useTiming, ResponseTimes, Playback } from './history';
import { coverage, suggestions } from '@/app/lib/tracking/automation';
import { clock, complete, minute, type Board } from '@/app/lib/tracking/model';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function Coverage({
  data,
  send,
  busy,
}: {
  data: Board;
  send: (body: Record<string, unknown>) => Promise<unknown>;
  busy: boolean;
}) {
  const groups = coverage(data.rows, data.targets ?? {}, data.now, data.settings);
  if (!groups.length) return null;
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Team coverage</h3>
          <span className="text-xs text-muted-foreground">Updated {clock(data.now)} EAT</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => {
            const label =
              g.required === undefined
                ? 'No target'
                : g.gap
                  ? 'Short by at least ' + g.gap
                  : g.inside < g.required
                    ? 'Verify coverage'
                    : g.extra
                      ? g.extra + ' above target'
                      : 'Covered';
            const color =
              g.required === undefined
                ? '#73868e'
                : g.gap
                  ? '#ba4f4b'
                  : g.inside < g.required
                    ? '#ba8525'
                    : '#318274';
            return (
              <div key={g.team} className="rounded-2xl border p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{g.space}</strong>
                  <span className="flex items-center gap-1.5 text-xs">
                    <span className="size-2 rounded-full" style={{ background: color }} />
                    {label}
                  </span>
                </div>
                <p className="my-2">
                  <b className="text-xl">{g.inside}</b> inside{' '}
                  {g.required !== undefined && ' / ' + g.required + ' required'} · {g.unknown} unverified
                </p>
                {!!g.required && (
                  <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full"
                      style={{ width: Math.min(100, (100 * g.inside) / g.required) + '%', background: color }}
                    />
                  </div>
                )}
                {!data.scoped && !g.captain && <p className="text-xs">No zone captain on duty</p>}
                {data.manage && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-medium">Set staffing target</summary>
                    <form
                      className="mt-2 flex flex-wrap items-end gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const value = new FormData(e.currentTarget).get('required');
                        void send({
                          action: 'target',
                          team: g.team,
                          required: value === '' ? null : Number(value),
                        });
                      }}
                    >
                      <label className="text-xs">
                        Volunteers required
                        <input
                          key={g.required}
                          className="mt-1 block w-32 rounded-lg border bg-background p-2"
                          type="number"
                          name="required"
                          min="0"
                          max="100000"
                          placeholder="No target"
                          defaultValue={g.required}
                        />
                      </label>
                      <Button type="submit" disabled={busy}>
                        Save
                      </Button>
                    </form>
                  </details>
                )}
              </div>
            );
          })}
        </div>
        {suggestions(groups).map((text, i) => (
          <p className="text-sm" key={i}>
            {text}
          </p>
        ))}
        <p className="text-xs text-muted-foreground">
          Team totals across assigned zones. Unverified includes stale, uncertain and missing readings. Only
          confirmed gaps are flagged. Map coverage uses teal for covered, amber for review and red for
          shortages.
        </p>
      </CardContent>
    </Card>
  );
}

export function FloorNotices() {
  const [issues, set] = useState<string[]>([]);
  useEffect(() => {
    let stopped = false;
    async function refresh() {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/tracking?view=desk&summary=1', {
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        const payload = res.ok ? await res.json() : null;
        if (!stopped) set(payload?.issues ?? []);
      } catch {
        if (!stopped) set([]);
      }
    }
    void refresh();
    const id = setInterval(refresh, 30000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, []);
  if (!issues.length) return null;
  return (
    <details className="rounded-2xl border p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        Live Floor · {issues.length} operational checks
      </summary>
      {Array.from(new Set(issues)).map((text) => (
        <p className="my-2" key={text}>
          {text} × {issues.filter((i) => i === text).length}
        </p>
      ))}
      <a className="underline" href="/admin/floor?tab=map">
        Review team coverage
      </a>
    </details>
  );
}

export function ShiftReports({ data }: { data: Board }) {
  const timing = useTiming(data.sample);
  const groups = new Map<string, Board['history']>();
  for (const c of data.history) {
    const list = groups.get(c.member) ?? [];
    list.push(c);
    groups.set(c.member, list);
  }
  if (!groups.size) return null;
  return (
    <Card>
      <CardContent>
        <details>
          <summary className="cursor-pointer font-semibold">
            Shift reports · {groups.size} assignments
          </summary>
          <p className="my-3 text-xs text-muted-foreground">
            Based on recorded checks and consecutive reliable readings. Unobserved time is excluded.
            Attendance is unchanged.
          </p>
          <div className="max-h-96 space-y-2 overflow-auto">
            {Array.from(groups, ([id, list]) => {
              const c = list[0],
                stats = c.stats;
              const checks = list.filter((x) => x.result !== 'Excused');
              const missed = checks.filter(
                (x) => data.now >= x.flag && (!complete(x) || (x.received ?? 0) >= x.flag),
              ).length;
              return (
                <details key={id} className="rounded-xl border p-3 text-sm">
                  <summary className="cursor-pointer">
                    {c.name} · {c.space} · {c.shift} ·{' '}
                    {new Date(c.due).toLocaleDateString('en-GB', { timeZone: 'Africa/Addis_Ababa' })} ·{' '}
                    {c.ended ? 'Ended' : 'Active'}
                  </summary>
                  <p className="mt-2">
                    {checks.filter(complete).length}/{checks.length} complete · {missed} missed deadlines ·{' '}
                    {checks.filter((x) => x.result === 'Uncertain').length} uncertain
                  </p>
                  {c.checkedIn && <p>Checked in {clock(c.checkedIn)} EAT</p>}
                  {c.stopped && <p>Location checks ended {clock(c.stopped)} EAT</p>}
                  {stats && (
                    <p>
                      {Math.floor(stats.insideMs / minute)} min observed inside · {stats.readings} readings ·{' '}
                      {stats.departures} confirmed departures · {stats.breaks} breaks ·{' '}
                      {Math.floor((stats.breakMs ?? 0) / minute)} completed break minutes ·{' '}
                      {stats.movements ?? 0} authorized moves or reassignments
                    </p>
                  )}
                  <ResponseTimes rows={timing} c={c} now={data.now} />
                  {data.manage && <Playback member={id} />}
                  {list.map((x) => (
                    <p key={x.id} className="mt-1 text-xs">
                      {clock(x.due)} EAT · {x.kind} · {x.result}
                    </p>
                  ))}
                </details>
              );
            })}
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
