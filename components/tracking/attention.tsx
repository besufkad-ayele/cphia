'use client';
import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { canRequest, clock, type Board, type Row } from '@/app/lib/tracking/model';
import { byCaptain, byNeed, medianDelay, need, presets, tally, type Need } from '@/app/lib/tracking/attention';

const outline = buttonVariants({ variant: 'outline', size: 'lg' });
const primary = cn(buttonVariants(), 'h-11');
const toneClass: Record<Need['tone'], string> = {
  red: 'text-rose-300',
  amber: 'text-amber-200',
  grey: 'text-zinc-400',
  green: 'text-emerald-300',
};
type Send = (body: Record<string, unknown>) => Promise<unknown>;

function Chip({ n }: { n: Need }) {
  return <span className={cn('rounded-full bg-white/5 px-2.5 py-1 text-xs font-semibold whitespace-nowrap', toneClass[n.tone])}>{n.label}</span>;
}

/** Next scheduled check for the group, so leads know the system will ask by itself. */
function nextCheck(rows: Row[]) {
  const next = rows.map((r) => r.next).filter((t): t is number => !!t).sort((a, b) => a - b)[0];
  return next ? 'Auto check ' + clock(next) : 'Auto checks on';
}

function Person({ r, d, send, busy, select }: { r: Row; d: Board; send: Send; busy: boolean; select: (r: Row) => void }) {
  const n = need(r, d.now);
  const asked = r.pending?.kind === 'Manual';
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <button type="button" className="min-w-0 text-left" onClick={() => select(r)}>
        <b className="block truncate">{r.name}</b>
        <small className="text-zinc-400">
          {r.code}
          {r.captain && d.lead === 'supervisor' ? ' · ' + r.captain : ''}
        </small>
      </button>
      <div className="flex flex-wrap items-center gap-2">
        <Chip n={n} />
        {d.request && (
          <button
            className={n.rank <= 2 ? primary : outline}
            disabled={busy || !canRequest(r, d.now)}
            onClick={() => void send({ action: 'request', ids: [r.id] })}
          >
            {asked ? 'Asked' : 'Check now'}
          </button>
        )}
      </div>
    </li>
  );
}

/** Captain and supervisor view: who needs attention first, with a one-tap manual check. */
export function LeadAttention({ d, send, busy, select }: { d: Board; send: Send; busy: boolean; select: (r: Row) => void }) {
  const [only, setOnly] = useState<string | null>(null);
  const all = byNeed(d.rows.filter((r) => r.person !== d.self), d.now);
  const people = only === null ? all : all.filter((x) => (x.r.captain || '') === only);
  const t = tally(all.map((x) => x.r), d.now);
  const urgent = t.outside + t.noAnswer + t.stale;
  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <b className="mr-auto text-base">{d.lead === 'supervisor' ? 'My space' : 'My volunteers'}</b>
          {urgent > 0 && <span className="rounded-full bg-white/5 px-2.5 py-1 font-semibold text-rose-300">{urgent} need attention</span>}
          <span className="rounded-full bg-white/5 px-2.5 py-1 font-semibold text-emerald-300">{t.ok} OK</span>
          <span className="text-xs text-zinc-400">{nextCheck(people.map((x) => x.r))}</span>
        </div>
        {d.lead === 'supervisor' && <CaptainSummary d={d} only={only} pick={setOnly} />}
        {only !== null && (
          <button type="button" className="justify-self-start text-sm underline" onClick={() => setOnly(null)}>
            Showing {only || 'No captain'} · show all
          </button>
        )}
        {!people.length ? (
          <p className="text-zinc-400">No volunteers on shift.</p>
        ) : (
          <ul className="divide-y divide-white/10">
            {people.map(({ r }) => (
              <Person key={r.id} r={r} d={d} send={send} busy={busy} select={select} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function CaptainSummary({ d, only, pick }: { d: Board; only: string | null; pick: (c: string | null) => void }) {
  const groups = byCaptain(d.rows.filter((r) => r.person !== d.self), d.now);
  if (!groups.length) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {groups.map(({ captain, t }) => (
        <button
          type="button"
          key={captain || 'none'}
          aria-pressed={only === captain}
          onClick={() => pick(only === captain ? null : captain)}
          className={cn(
            'rounded-xl border border-white/10 p-3 text-left hover:bg-white/5',
            !captain && 'border-amber-300/40',
            only === captain && 'ring-1 ring-[#e7c15a]',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <b>{captain || 'No captain'}</b>
            {t.escalated > 0 && <span className="text-xs font-semibold text-rose-300">Escalated to you</span>}
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {[
              t.ok && t.ok + ' OK',
              t.outside && t.outside + ' outside',
              t.noAnswer && t.noAnswer + ' no answer',
              t.stale && t.stale + ' out of date',
              t.unknown && t.unknown + ' waiting',
            ]
              .filter(Boolean)
              .join(' · ') || t.total + ' on shift'}
          </p>
        </button>
      ))}
    </div>
  );
}

/** Super admin view: is live location working, and where are the problems. */
export function Health({ d }: { d: Board }) {
  const vols = d.rows.filter((r) => r.role === 'Volunteer' && r.duty !== 'Checked out');
  const t = tally(vols, d.now);
  const live = vols.filter((r) => r.last?.fix && d.now - r.last.fix.captured < d.settings.stale * 60000).length;
  const delay = medianDelay(vols, d.now, d.settings.stale);
  const spaces = new Map<string, Row[]>();
  for (const r of vols) spaces.set(r.space, [...(spaces.get(r.space) || []), r]);
  const worst = [...spaces]
    .map(([space, rows]) => ({ space, t: tally(rows, d.now) }))
    .filter((x) => x.t.outside + x.t.noAnswer + x.t.stale > 0)
    .sort((a, b) => b.t.outside + b.t.noAnswer + b.t.stale - (a.t.outside + a.t.noAnswer + a.t.stale))
    .slice(0, 8);
  const tiles: [string, string, string?][] = [
    ['Live now', live + ' / ' + t.total],
    ['Outside', String(t.outside), t.outside ? 'text-rose-300' : ''],
    ['No answer', String(t.noAnswer), t.noAnswer ? 'text-rose-300' : ''],
    ['Out of date', String(t.stale), t.stale ? 'text-amber-200' : ''],
    ['Delay', delay === null ? '–' : delay.toFixed(1) + ' s'],
  ];
  return (
    <Card>
      <CardContent className="grid gap-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {tiles.map(([label, value, tone]) => (
            <div key={label} className="rounded-xl bg-white/5 p-3">
              <small className="text-zinc-400">{label}</small>
              <b className={cn('block text-2xl tabular-nums', tone)}>{value}</b>
            </div>
          ))}
        </div>
        {worst.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Space</TableHead>
                <TableHead>On shift</TableHead>
                <TableHead>Outside</TableHead>
                <TableHead>No answer</TableHead>
                <TableHead>Out of date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {worst.map(({ space, t }) => (
                <TableRow key={space}>
                  <TableCell className="font-medium">{space}</TableCell>
                  <TableCell>{t.total}</TableCell>
                  <TableCell className={t.outside ? 'text-rose-300' : ''}>{t.outside}</TableCell>
                  <TableCell className={t.noAnswer ? 'text-rose-300' : ''}>{t.noAnswer}</TableCell>
                  <TableCell className={t.stale ? 'text-amber-200' : ''}>{t.stale}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** Ready-made schedules for automatic checks. Other settings are kept. */
export function Presets({ d, send, busy }: { d: Board; send: Send; busy: boolean }) {
  const s = d.settings;
  const current = Object.entries(presets).find(([, p]) =>
    Object.entries(p).every(([k, v]) => s[k as keyof typeof s] === v),
  )?.[0];
  return (
    <Card>
      <CardContent className="grid gap-3">
        <b>Check schedule</b>
        <div className="grid gap-2 sm:grid-cols-3">
          {Object.entries(presets).map(([name, p]) => (
            <button
              key={name}
              type="button"
              aria-pressed={current === name}
              disabled={busy}
              className={cn(outline, 'h-auto flex-col items-start py-3 text-left whitespace-normal', current === name && 'border-[#e7c15a] bg-[#e7c15a]/10')}
              onClick={() => {
                if (current !== name && confirm('Use ' + name + ' for all spaces?'))
                  void send({ action: 'settings', settings: { ...s, ...p } });
              }}
            >
              <b>{name}{current === name ? ' ✓' : ''}</b>
              <small className="text-zinc-400">
                Every {p.interval >= 60 ? p.interval / 60 + ' h' : p.interval + ' min'} · escalate {p.escalation} min
              </small>
            </button>
          ))}
        </div>
        {!current && <small className="text-zinc-400">Custom values below</small>}
      </CardContent>
    </Card>
  );
}

