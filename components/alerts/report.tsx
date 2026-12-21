'use client';
import { useState } from 'react';
import { Download, Printer, ArrowRight, Clock3, Activity } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { priorities, type View } from '@/app/lib/alerts/model';
import {
  analyze,
  dateKey,
  duration,
  eat,
  range,
  targetLabel,
  type Filters,
  type Analysis,
} from '@/app/lib/alerts/analytics';
import { populateWorkbook } from '@/app/lib/alerts/workbook';

function Breakdown({
  title,
  list,
  choose,
}: {
  title: string;
  list: Analysis['areas'];
  choose: (key: string) => void;
}) {
  return (
    <Card>
      <CardContent className="grid gap-4">
        <h3 className="font-semibold">{title}</h3>
        {list.map((g) => (
          <button
            type="button"
            key={g.id}
            onClick={() => choose(g.id)}
            className="grid gap-1.5 text-left hover:text-amber-200"
          >
            <span className="flex justify-between gap-2">
              <span>{g.label}</span>
              <strong>{g.total}</strong>
            </span>
            <span className="h-1.5 rounded-full bg-white/10">
              <span
                className="block h-full rounded-full bg-[#e7c15a]"
                style={{ width: (g.total / list[0].total) * 100 + '%' }}
              />
            </span>
            <span className="text-xs text-zinc-400">
              {g.active} active · {g.missed} missed target · {duration(g.median)} median response
            </span>
          </button>
        ))}
      </CardContent>
    </Card>
  );
}
export function Report({
  items,
  practice,
  now,
  filters,
  update,
  choose,
}: {
  items: View[];
  practice: boolean;
  now: number;
  filters: Filters;
  update: (f: Filters) => void;
  choose: (id: string) => void;
}) {
  const [saving, setSaving] = useState(false),
    [error, warn] = useState(''),
    [limit, more] = useState(10);
  const safe = items.filter((i) => !i.confidential);
  const a = analyze(safe, filters, now);
  const m = a?.summary;
  const events = new Map(
    safe.map((i) => [i.area.event, i.area.name.includes(' · ') ? i.area.name.split(' · ')[0] : i.area.event]),
  );
  const spaces = new Map(
    safe.filter((i) => !filters.event || i.area.event === filters.event).map((i) => [i.area.id, i.area.name]),
  );
  function change(patch: Partial<Filters>) {
    more(10);
    update({ ...filters, ...patch });
  }
  function select(key: keyof Filters, label: string, choices: Map<string, string>) {
    return (
      <label>
        {label}
        <select
          value={filters[key]}
          onChange={(e) => change({ [key]: e.target.value, ...(key === 'event' ? { space: '' } : {}) })}
        >
          <option value="">All</option>
          {[...choices].map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function download() {
    if (!a) return;
    setSaving(true);
    warn('');
    try {
      const { Workbook } = await import('exceljs');
      const book = new Workbook();
      populateWorkbook(
        book,
        a,
        { ...filters, event: events.get(filters.event) ?? filters.event },
        practice,
        now,
      );
      const file = new Blob([await book.xlsx.writeBuffer()], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = (practice ? 'practice-' : '') + 'alerts-' + filters.from + '-' + filters.to + '.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      warn('Could not create the workbook. Please retry.');
    } finally {
      setSaving(false);
    }
  }
  const peak = a?.hours.reduce((best, h) => (h.total > best.total ? h : best));
  const max = Math.max(1, ...(a?.trend.map((t) => t.total) ?? []));
  const delta = a ? a.summary.total - a.previous.total : 0;
  const scope = [
    events.get(filters.event),
    spaces.get(filters.space),
    filters.category,
    filters.priority,
    filters.status,
  ]
    .filter(Boolean)
    .join(' · ');
  const attention =
    a?.rows.filter((r) => r.late || r.review || r.need || (r.active && r.priority === 'Critical')) ?? [];
  return (
    <section className="incident-report grid min-w-0 gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#e7c15a]">
            {practice ? 'AICC · Practice' : 'Ethiopia Volunteers · Operations'} · EAT
          </p>
          <h2 className="mt-1 text-xl font-semibold">Incident overview</h2>
          <p className="text-xs text-zinc-400">
            {filters.from} – {filters.to} · {scope || 'All accessible operational reports'} · Updated{' '}
            {eat(now)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button disabled={!m?.total || saving} onClick={download}>
            <Download />
            {saving ? 'Preparing…' : 'Export Excel'}
          </Button>
          <Button disabled={!m?.total} variant="outline" onClick={() => window.print()}>
            <Printer />
            Print / PDF
          </Button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-3 rounded-xl border border-white/10 bg-black/20 p-4 print:hidden">
        <div className="flex flex-wrap gap-2">
          {[1, 7, 30].map((d) => (
            <Button
              key={d}
              variant={
                filters.from === range(now, d).from && filters.to === dateKey(now) ? 'default' : 'outline'
              }
              onClick={() => change({ from: range(now, d).from, to: dateKey(now) })}
            >
              {d === 1 ? 'Today' : d + ' days'}
            </Button>
          ))}
          <Button variant="ghost" onClick={() => change(range(now))}>
            Reset filters
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-4 xl:grid-cols-7">
          {(['from', 'to'] as const).map((k) => (
            <label key={k}>
              {k === 'from' ? 'From' : 'Through'}
              <input
                type="date"
                max={dateKey(now)}
                value={filters[k]}
                onChange={(e) => change({ [k]: e.target.value })}
              />
            </label>
          ))}
          {select('event', 'Event', events)}
          {select('space', 'Space', spaces)}
          {select(
            'category',
            'Category',
            new Map([...new Set(safe.map((i) => i.category))].sort().map((c) => [c, c])),
          )}
          {select('priority', 'Priority', new Map(priorities.map((p) => [p, p])))}
          {select(
            'status',
            'Status',
            new Map(
              ['Submitted', 'Acknowledged', 'Responding', 'On scene', 'Resolved', 'Closed', 'Cancelled'].map(
                (s) => [s, s],
              ),
            ),
          )}
        </div>
      </div>
      {!a || !m ? (
        <p role="alert">Choose a valid date range of up to 366 days ending today or earlier.</p>
      ) : !m.total ? (
        <p className="rounded-xl border border-white/10 p-8 text-center">
          No operational reports match these filters.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Reports', m.total, (delta > 0 ? '+' : '') + delta + ' vs previous period'],
              ['Active now', m.active, m.critical + ' critical · ' + m.late + ' overdue'],
              [
                'Median first response',
                duration(m.median),
                m.ackCount + ' recorded · ' + duration(m.mean) + ' mean',
              ],
              [
                'Within target',
                m.rate === null ? '—' : m.rate + '%',
                m.onTime + ' on time · ' + m.missed + ' missed',
              ],
            ].map(([label, value, note]) => (
              <Card key={label}>
                <CardContent className="grid gap-1">
                  <p className="text-xs text-zinc-400">{label}</p>
                  <strong className="text-2xl tabular-nums">{value}</strong>
                  <p className="text-xs text-zinc-400">{note}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <Card>
            <CardContent className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Activity size={17} />
                  Reports by submission date
                </h3>
                <span className="text-xs text-zinc-400">
                  {a.previous.total} in previous period · {a.priorStart} – {a.priorEnd}
                </span>
              </div>
              <div className="flex h-40 items-end gap-1 border-b border-white/15 sm:gap-2">
                {a.trend.map((t) => {
                  const label = t.label === t.until ? t.label : t.label + ' – ' + t.until;
                  return (
                    <button
                      type="button"
                      key={t.label}
                      aria-label={label + ' · ' + t.total + (t.total === 1 ? ' report' : ' reports')}
                      title={label + ' · ' + t.total + (t.total === 1 ? ' report' : ' reports')}
                      onClick={() => change({ from: t.label, to: t.until })}
                      className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 text-xs hover:text-amber-200"
                    >
                      {a.trend.length <= 14 && t.total > 0 && t.total}
                      <span
                        style={{ height: Math.max(1, (t.total / max) * 82) + '%' }}
                        className={
                          'chart-bar w-full max-w-20 rounded-t-sm ' +
                          (t.total ? 'bg-teal-400/80 hover:bg-amber-200' : 'bg-white/15')
                        }
                      />
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-between gap-1 text-xs text-zinc-400">
                {a.trend.map((t, n) =>
                  a.trend.length <= 7 || n === 0 || n === a.trend.length - 1 ? (
                    <span key={t.label}>{t.label.slice(5)}</span>
                  ) : null,
                )}
              </div>
              <p className="text-xs text-zinc-400">
                Dates use month-day order. Select a bar to narrow the period. Today includes reports received
                so far.
              </p>
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="grid gap-3">
                <h3 className="font-semibold">Needs attention · {attention.length}</h3>
                {attention.length === 0 && (
                  <p>
                    No active critical alerts, overdue actions or unfilled staffing requests in this
                    selection.
                  </p>
                )}
                {attention.slice(0, 6).map((r) => (
                  <button
                    className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 text-left"
                    key={r.id}
                    onClick={() => choose(r.id)}
                  >
                    <span>
                      {r.category}
                      <small className="block text-zinc-400">
                        {r.area} · {r.reference}
                      </small>
                    </span>
                    <span className="text-xs text-rose-300">
                      {[
                        r.late ? 'Response overdue' : '',
                        r.review ? 'Confirmation overdue' : '',
                        r.need ? r.need + ' needed' : '',
                        r.priority === 'Critical' && r.active ? 'Critical' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <ArrowRight size={15} />
                  </button>
                ))}
                {attention.length > 6 && <p>{attention.length - 6} more in the incident list.</p>}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="grid gap-3">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Clock3 size={16} />
                  Recurring issues
                </h3>
                {a.recurring.length === 0 && <p>No category reached three reports in one space.</p>}
                {a.recurring.map((g) => (
                  <button
                    key={g.id}
                    className="flex justify-between gap-3 text-left hover:text-amber-200"
                    onClick={() => {
                      const [space, category] = JSON.parse(g.id);
                      change({ space, category });
                    }}
                  >
                    <span>{g.label}</span>
                    <strong>{g.total}</strong>
                  </button>
                ))}
                {peak && peak.total > 0 && (
                  <p>
                    Busiest hour · {String(peak.hour).padStart(2, '0')}:00 EAT · {peak.total} reports
                  </p>
                )}
                <p className="text-xs text-zinc-400">
                  Three or more reports of one category in one space. Cancelled cases are excluded. Multiple
                  reports may describe the same incident.
                </p>
              </CardContent>
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Breakdown title="Operational spaces" list={a.areas} choose={(space) => change({ space })} />
            <Breakdown title="Categories" list={a.categories} choose={(category) => change({ category })} />
          </div>
          <Card>
            <CardContent className="grid gap-3">
              <h3 className="font-semibold">Response and resolution</h3>
              <div className="overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      {['Priority', 'Target', 'Reports', 'On time', 'Missed', 'Median response'].map((s) => (
                        <th className="pr-4 pb-2" key={s}>
                          {s}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {priorities.map((p) => {
                      const g = a.priorities.find((r) => r.id === p);
                      return (
                        <tr key={p} className="border-t border-white/10">
                          {[
                            p,
                            targetLabel(p),
                            g?.total ?? 0,
                            g?.onTime ?? 0,
                            g?.missed ?? 0,
                            duration(g?.median ?? null),
                          ].map((v, i) => (
                            <td className="whitespace-nowrap py-2 pr-4" key={i}>
                              {v}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p>
                {m.pending} pending closure · {m.closed} closed · {m.cancelled} cancelled ·{' '}
                {duration(m.resolution)} median time to resolution
              </p>
              <p>
                {m.reopened} reopened · {m.handovers} handed over · {m.overrides} closed by override ·{' '}
                {m.need} unfilled volunteer places
              </p>
              <p className="text-xs text-zinc-400">
                First response runs from submission to the first acknowledgment or response. Unanswered
                reports past their target count as missed. Cancelled reports and those still within the
                response window are excluded from the rate. Confidential reports are excluded throughout.
              </p>
            </CardContent>
          </Card>
          <details className="rounded-xl border border-white/10 p-4 print:hidden">
            <summary className="cursor-pointer font-semibold">Incident list · {m.total}</summary>
            {a.rows.slice(0, limit).map((r) => (
              <button
                key={r.id}
                onClick={() => choose(r.id)}
                className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-white/10 py-3 text-left"
              >
                <span>
                  {r.reference} · {r.category}
                  <small className="block text-zinc-400">
                    {r.area} · {eat(r.created)}
                  </small>
                </span>
                <span>
                  {r.status} · {r.result}
                </span>
              </button>
            ))}
            {limit < m.total && (
              <Button variant="outline" onClick={() => more(limit + 20)}>
                Show more
              </Button>
            )}
          </details>
        </>
      )}
    </section>
  );
}
