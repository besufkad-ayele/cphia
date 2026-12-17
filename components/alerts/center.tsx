'use client';
import { FloorNotices } from '../tracking/coverage';
import { Countdown, Sound, QuickSOS, Notices, CoordinationPanel } from './operations';
import Link from 'next/link';
import { href } from '@/lib/app-href';
import { AlertButton, AlertContext } from './indicator';
import { useContext, useState, useEffect, useCallback, useRef } from 'react';
import { ChevronRight, RefreshCw, Siren, ShieldCheck } from 'lucide-react';
import { nextStep } from './next-step';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  duplicates,
  overdue,
  alertSummary,
  incidentTab,
  type Board,
  priorities,
  open,
  stage,
  ref,
  defaultSettings,
} from '@/app/lib/alerts/model';
import { practiceDesk, cast } from '@/app/lib/alerts/practice';
import { Compose, type Send } from './compose';
import { Detail, clock } from './detail';
import { Report } from './report';
import { range, type Filters } from '@/app/lib/alerts/analytics';
import { SettingsForm, Locations } from './tools';
import './center.css';

export function AlertCenter({
  desk,
  practice,
  previewRole,
}: {
  desk: boolean;
  practice: boolean;
  previewRole?: string;
}) {
  const shared = useContext(AlertContext);
  const [localDemo] = useState(() => (practice && !shared ? practiceDesk() : null));
  const demo = shared?.demo ?? localDemo;
  const [localRole, setLocalRole] = useState(() => {
    const index = cast.findIndex((a) => a.id === previewRole);
    return practice && index >= 0 ? index : desk ? 0 : 1;
  });
  const role = shared?.role ?? localRole,
    setRole = shared?.setRole ?? setLocalRole;
  return (
    <section className="alert-center mx-auto grid w-full max-w-6xl gap-4 text-sm text-zinc-100">
      {demo && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-amber-100 print:hidden">
          <div className="mr-auto">
            <strong>Practice · AICC</strong>
            <p>No one is contacted. Reload to reset.</p>
          </div>
          <select
            aria-label="Practice role"
            className="max-w-full"
            value={role}
            onChange={(e) => setRole(Number(e.target.value))}
          >
            {cast.map((a, n) => (
              <option key={a.id} value={n}>
                {a.role} · {a.name}
                {a.areas[0]?.active === false ? ' · Off shift' : ''}
              </option>
            ))}
          </select>
        </div>
      )}
      <Workspace key={role} demo={demo} role={role} desk={desk} />
    </section>
  );
}
type Input = Record<string, unknown>;
function Workspace({
  demo,
  role,
  desk,
}: {
  demo: ReturnType<typeof practiceDesk> | null;
  role: number;
  desk: boolean;
}) {
  const shared = useContext(AlertContext);
  const [simulateOffline, simulate] = useState(false);
  const [queued, queue] = useState<Input>();
  const [reportFilters, setReportFilters] = useState<Filters>();
  const [offline, disconnect] = useState(false);
  const [data, show] = useState<Board>(),
    [error, warn] = useState(''),
    [notice, tell] = useState(''),
    [busy, wait] = useState(false);
  const [tab, switchTab] = useState('Active Alerts'),
    [id, select] = useState(''),
    [search, find] = useState(''),
    [priority, filter] = useState('');
  const sequence = useRef(0),
    writing = useRef(false),
    previous = useRef<Board | undefined>(undefined);
  const endpoint = desk ? '/api/admin/alerts' : '/api/portal/alerts';
  const refresh = useCallback(
    async (body?: Input) => {
      if (writing.current) return false;
      const n = ++sequence.current;
      let saved = false;
      if (body) {
        writing.current = true;
        wait(true);
        warn('');
        tell('');
      }
      try {
        async function request(input?: Input) {
          const res = await fetch(endpoint, {
            cache: 'no-store',
            signal: AbortSignal.timeout(15000),
            ...(input
              ? {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...input, expectedActor: input.expectedActor ?? previous.current?.actor.id }),
                }
              : {}),
          });
          if (sequence.current !== n) throw Error();
          if ([401, 403].includes(res.status)) {
            queue(undefined);
            show(undefined);
            previous.current = undefined;
            throw Error('Access unavailable. Check your sign-in and permissions.');
          }
          const json = await res.json();
          if (!res.ok) throw Error(json.message || 'Request failed. Refresh to check the status.');
          return json;
        }
        if (!demo && body) {
          await request(body);
          saved = true;
        }
        const next: Board = demo ? demo(cast[role], body) : await request();
        if (sequence.current !== n) return false;
        if (
          !body &&
          previous.current?.items &&
          next.items.some(
            (i) => !previous.current?.items.some((old) => old.id === i.id && old.revision === i.revision),
          )
        )
          tell('Your alert inbox has updates.');
        if (previous.current && previous.current.actor.id !== next.actor.id) {
          window.location.reload();
          return false;
        }
        if (!previous.current && next.actor.role === 'Safeguarding') switchTab('Confidential');
        if (
          !previous.current &&
          next.actor.role !== 'Volunteer' &&
          next.actor.role !== 'Safeguarding' &&
          new URLSearchParams(window.location.search).get('tab') === 'reports'
        )
          switchTab('Reports & Analytics');
        previous.current = next;
        show(next);
        if (!body) warn((old) => (old.startsWith('Refresh failed') ? '' : old));
        return true;
      } catch (e) {
        if (n === sequence.current)
          warn(
            saved
              ? 'Saved. Refresh to load the updated inbox.'
              : (!body ? 'Refresh failed. ' : '') +
                  (e instanceof Error && e.name === 'Error'
                    ? e.message
                    : 'Could not confirm delivery. Check your connection and retry.'),
          );
        return saved;
      } finally {
        if (body) {
          writing.current = false;
          wait(false);
        }
      }
    },
    [demo, role, endpoint],
  );
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('incident')) select(params.get('incident')!);
    if (params.has('private') || (demo && cast[role].role === 'Safeguarding')) switchTab('Confidential');
    if (params.get('new') === '1' && (!demo || role === 1)) select('new');
    const lost = () => disconnect(true);
    const reload = () => {
      disconnect(!navigator.onLine);
      if (!document.hidden && navigator.onLine) void refresh();
    };
    window.addEventListener('offline', lost);
    disconnect(!navigator.onLine);
    void refresh();
    const timer = setInterval(reload, 10000);
    window.addEventListener('online', reload);
    document.addEventListener('visibilitychange', reload);
    return () => {
      sequence.current++;
      clearInterval(timer);
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', reload);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [refresh, demo, role]);
  function go(to: string) {
    select(to);
    warn('');
    tell('');
    window.scrollTo(0, 0);
  }
  const send: Send = async (body) => {
    if (!demo && !navigator.onLine) disconnect(true);
    if ((demo ? simulateOffline : !navigator.onLine) && body.action !== 'Advance') {
      if (body.action === 'Send' && !body.confidential && data && !queued) {
        queue({ ...body, expectedActor: data.actor.id });
        warn('');
        tell('');
        return false;
      }
      warn('Unsent. Reconnect and try again.');
      return false;
    }
    const ok = await refresh(body);
    if (!ok && !demo && !navigator.onLine && body.action === 'Send' && !body.confidential && data) {
      disconnect(true);
      queue({ ...body, expectedActor: data.actor.id });
      warn('');
      return false;
    }
    if (ok && body.action === 'Send') {
      select(String(body.id));
      switchTab(body.confidential ? 'Confidential' : 'Active Alerts');
      tell(
        demo
          ? 'Practice alert recorded. Switch roles to follow the response.'
          : 'Alert recorded. Check the history for acknowledgment.',
      );
      window.scrollTo(0, 0);
    } else if (ok && body.action !== 'Advance' && body.action !== 'Position') {
      const messages: Record<string, string> = {
        'Issue resolved': 'Resolution confirmed. Staff can now close the alert.',
        'Issue still exists': 'Alert reopened and returned to the response queue.',
        Resolve: 'Resolution recorded. Waiting for the reporter to confirm.',
        Close: 'Alert closed.',
      };
      tell(messages[String(body.action)] ?? 'Changes saved.');
    }
    return ok;
  };
  const online = demo ? !simulateOffline : !offline;
  useEffect(() => {
    if (!queued) return;
    function block(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', block);
    return () => window.removeEventListener('beforeunload', block);
  }, [queued]);
  useEffect(() => {
    if (!queued || !online || !data) return;
    if (queued.expectedActor !== data.actor.id) {
      queue(undefined);
      warn('Unsent alert discarded because the account changed.');
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const ok = await refresh(queued);
      if (cancelled) return;
      if (ok) {
        select(String(queued.id));
        switchTab('Active Alerts');
        tell(demo ? 'Queued practice alert recorded.' : 'Queued alert recorded. Check for acknowledgment.');
        queue(undefined);
      } else if (navigator.onLine || demo) {
        queue(undefined);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [queued, online, refresh, data?.actor.id]);
  const item = data?.items.find((i) => i.id === id);
  const summary = data ? alertSummary(data.items, data.actor.role === 'Volunteer') : null;
  const setSummary = shared?.setSummary,
    openInbox = shared?.openInbox;
  useEffect(() => {
    setSummary?.(data ? alertSummary(data.items, data.actor.role === 'Volunteer') : null);
  }, [data, setSummary]);
  const openPending = useCallback(() => {
    select('');
    switchTab(summary?.privatePending ? 'Confidential' : 'Active Alerts');
    find('');
    filter('');
    tell('');
    warn('');
    window.scrollTo(0, 0);
  }, [summary?.privatePending]);
  useEffect(() => {
    if (!openInbox) return;
    openInbox.current = openPending;
    return () => {
      openInbox.current = null;
    };
  }, [openInbox, openPending]);
  const items = data?.items.filter((i) => !i.confidential) ?? [];
  const active = items.filter(open);
  const staff = data?.actor.role !== 'Volunteer';
  const reporting = tab === 'Reports & Analytics' && !id;
  const related = staff && item ? duplicates(item, active) : [];
  const late = items.filter((i) => overdue(i, data?.now ?? 0)).length;
  const rows = (data?.items ?? [])
    .filter((i) => incidentTab(i) === tab)
    .filter(
      (i) =>
        (!priority || i.priority === priority) &&
        [ref(i), i.category, i.place, i.area.name, i.name, i.status, i.owner?.name]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        priorities.indexOf(a.priority) - priorities.indexOf(b.priority) ||
        Number(!!nextStep(b).action) - Number(!!nextStep(a).action) ||
        b.created - a.created,
    );
  const confirmations = items.filter((i) => i.allowed.includes('Issue resolved'));
  return (
    <>
      <header className="alert-heading">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold tracking-tight">Alert Center</h1>
          <p className="mt-1 text-xs text-zinc-400">
            {data
              ? data.actor.name + ' · ' + data.actor.role + ' · Updates every 10s'
              : 'Incident reporting and response'}
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Button
            aria-label="Refresh alerts"
            variant="outline"
            className="size-11"
            disabled={busy}
            onClick={() => {
              warn('');
              void refresh();
            }}
          >
            <RefreshCw />
          </Button>
          {!queued && !!data?.actor.areas.length && id !== 'new' && (
            <Button className="h-11 bg-rose-700 text-white hover:bg-rose-600" onClick={() => go('new')}>
              <Siren /> Report alert
            </Button>
          )}
          {!shared && <AlertButton summary={summary} onClick={openPending} />}
        </div>
      </header>
      {demo && (
        <details className="alert-utilities print:hidden">
          <summary>Practice controls{simulateOffline ? ' · Offline simulation on' : ''}</summary>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="outline" disabled={busy} onClick={() => send({ action: 'Advance' })}>
              +1 min
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => send({ action: 'Advance', minutes: 15 })}
            >
              +15 min
            </Button>
            <label className="tick">
              <input type="checkbox" checked={simulateOffline} onChange={(e) => simulate(e.target.checked)} />
              Simulate offline delivery
            </label>
          </div>
        </details>
      )}
      {queued && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-orange-950 p-4"
        >
          Unsent · Stay on this page. Your alert will retry on reconnect. Leaving discards it.
          <Button variant="outline" disabled={busy} onClick={() => queue(undefined)}>
            Cancel retry
          </Button>
        </div>
      )}
      {!online && !queued && (
        <p role="alert">
          Offline. Operational submissions will wait in this tab. Retry confidential reports manually when
          online.
        </p>
      )}
      {error && (
        <div role="alert" className="sticky top-2 z-10 rounded-xl bg-rose-950 p-3 text-rose-100">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl bg-teal-400/10 p-3 text-teal-100">
          {notice}
        </div>
      )}
      {!data ? (
        !error && <p>Loading alerts…</p>
      ) : (
        <fieldset className="grid min-w-0 grid-cols-1 gap-4" disabled={busy || !!queued}>
          <Notices data={data} send={send} />
          {!id && !reporting && data.actor.areas.length > 0 && (
            <QuickSOS data={data} practice={!!demo} send={send} />
          )}
          {!reporting && (staff || data.delivery) && (
            <details className="alert-utilities print:hidden">
              <summary>
                {staff && !id
                  ? 'Response tools · Sound, availability & coordination'
                  : 'Notification settings'}
              </summary>
              <div className="mt-3 grid gap-3">
                {staff && <Sound count={summary?.pending ?? 0} />}
                {!id && staff && <CoordinationPanel data={data} practice={!!demo} send={send} />}
                {!reporting && data.delivery && (
                  <label className="tick print:hidden">
                    <input
                      type="checkbox"
                      disabled={!data.delivery.connected && !data.delivery.enabled}
                      checked={data.delivery.enabled}
                      onChange={(e) => void send({ action: 'Delivery', enabled: e.target.checked })}
                    />
                    Send discreet notices to my linked push and Telegram channels{' '}
                    {!data.delivery.connected && '· Connect a channel in Live floor first'}
                  </label>
                )}
              </div>
            </details>
          )}
          {related.length > 0 && (
            <div>
              Possibly related alerts in this space within 15 minutes{' '}
              {related.map((r) => (
                <Button key={r.id} variant="outline" onClick={() => go(r.id)}>
                  {ref(r)}
                </Button>
              ))}
            </div>
          )}
          {id === 'new' ? (
            <Compose data={data} send={send} practice={!!demo} close={() => go('')} />
          ) : item ? (
            <Detail
              endpoint={demo ? undefined : endpoint}
              key={id}
              item={item}
              data={data}
              send={send}
              back={() => {
                const target = incidentTab(item);
                if (tab === 'Reports & Analytics') {
                  go('');
                  return;
                }
                if ((target !== tab && tab !== 'Locations') || !open(item)) {
                  switchTab(target);
                  find('');
                  filter('');
                }
                go('');
              }}
            />
          ) : (
            <>
              {tab === 'Active Alerts' && confirmations.length > 0 && (
                <button
                  className="alert-followup"
                  onClick={() => {
                    if (confirmations.length === 1) go(confirmations[0].id);
                    else {
                      switchTab('Pending Closure');
                      find('');
                      filter('');
                    }
                  }}
                >
                  <span>
                    <strong>Confirm resolution</strong>
                    <br />
                    {confirmations.length === 1
                      ? confirmations[0].category
                      : confirmations.length + ' alerts need your confirmation'}
                  </span>
                  <ChevronRight size={18} />
                </button>
              )}
              {tab === 'Active Alerts' && staff && late > 0 && (
                <button
                  className="alert-followup"
                  onClick={() => {
                    switchTab('Pending Closure');
                    find('');
                    filter('');
                  }}
                >
                  {late} overdue · Review pending closures <ChevronRight size={18} />
                </button>
              )}
              {!reporting && tab !== 'Confidential' && (
                <dl className="alert-stats">
                  {[
                    ['Open', active.length],
                    ['Critical', active.filter((i) => i.priority === 'Critical').length],
                    ['Awaiting response', active.filter((i) => !i.ack).length],
                    ['With management', active.filter((i) => stage(i, data.now) > 0).length],
                  ].map(([label, count]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd className={label === 'Critical' && count ? 'text-rose-300' : ''}>{count}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <nav
                aria-label="Alert views"
                className="alert-tabs flex flex-wrap gap-1 rounded-xl border border-white/10 bg-black/25 p-1 print:hidden"
              >
                {[
                  'Active Alerts',
                  'Pending Closure',
                  'History',
                  'Confidential',
                  ...(staff && data.actor.role !== 'Safeguarding'
                    ? ['Locations', 'Reports & Analytics']
                    : []),
                  ...(data.actor.role === 'Super admin' ? ['Settings'] : []),
                ].map((t) => (
                  <button
                    type="button"
                    key={t}
                    aria-current={tab === t ? 'page' : undefined}
                    onClick={() => {
                      switchTab(t);
                      find('');
                      filter('');
                      tell('');
                      warn('');
                    }}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-zinc-300 aria-[current=page]:font-semibold"
                  >
                    {t === 'Confidential' && <ShieldCheck size={16} />}
                    {t}
                    {t === 'Pending Closure' && items.some((i) => i.status === 'Resolved') && (
                      <span className="rounded-full bg-amber-400/20 px-2 text-xs">
                        {items.filter((i) => i.status === 'Resolved').length}
                      </span>
                    )}
                  </button>
                ))}
              </nav>
              {desk && tab === 'Active Alerts' && <FloorNotices />}
              {tab === 'Settings' ? (
                <SettingsForm
                  config={data.settings.global ?? data.settings.AICC ?? defaultSettings}
                  send={send}
                />
              ) : tab === 'Reports & Analytics' ? (
                <Report
                  items={items}
                  practice={!!demo}
                  now={data.now}
                  filters={reportFilters ?? range(data.now)}
                  update={setReportFilters}
                  choose={go}
                />
              ) : tab === 'Locations' ? (
                <>
                  {desk && shared && (
                    <Link className="text-amber-200 underline" href={href('/admin/floor?tab=map')}>
                      Open Live Floor map
                    </Link>
                  )}
                  <Locations items={active} choose={go} />
                </>
              ) : (
                <>
                  {tab === 'Confidential' && (
                    <p>
                      Identified reports shared only with the selected safeguarding officer. Excluded from
                      maps, totals and exports.
                    </p>
                  )}
                  <div className="alert-filter flex gap-2">
                    <input
                      type="search"
                      className="min-w-0 flex-1"
                      aria-label="Search alerts"
                      placeholder="Search alerts, people or places"
                      value={search}
                      onChange={(e) => find(e.target.value)}
                    />
                    <select
                      aria-label="Filter priority"
                      value={priority}
                      onChange={(e) => filter(e.target.value)}
                    >
                      <option value="">All priorities</option>
                      {priorities.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <Card className="gap-0 py-0">
                    {rows.map((i) => {
                      const step = nextStep(i);
                      return (
                        <button key={i.id} className="alert-row" onClick={() => go(i.id)}>
                          <span className="grid min-w-0 gap-1.5">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className={'priority ' + i.priority}>{i.priority}</span>
                              <strong className="text-base">{i.category}</strong>
                              {staff && duplicates(i, active).length > 0 && (
                                <small className="text-amber-200">Possible duplicate</small>
                              )}
                            </span>
                            <span className="text-zinc-300">
                              {i.area.name} · {i.place || ref(i)}
                            </span>
                            <span className="text-xs text-zinc-400">
                              {i.status} · {clock(i.created)} EAT
                            </span>
                            <Countdown item={i} now={data.now} />
                          </span>
                          <span className={step.action ? 'alert-review' : 'alert-view'}>
                            {step.action === 'Issue resolved'
                              ? 'Confirm resolution'
                              : step.action
                                ? 'Next · ' + step.label
                                : 'View details'}
                            <ChevronRight size={16} aria-hidden />
                          </span>
                        </button>
                      );
                    })}
                    {!rows.length && (
                      <div className="grid justify-items-center gap-2 p-7 text-center">
                        <strong>
                          {search || priority
                            ? 'No matching alerts'
                            : tab === 'Active Alerts'
                              ? 'No active alerts'
                              : 'No alerts in this view'}
                        </strong>
                        {search || priority ? (
                          <Button
                            variant="outline"
                            onClick={() => {
                              find('');
                              filter('');
                            }}
                          >
                            Clear filters
                          </Button>
                        ) : (
                          tab === 'Active Alerts' &&
                          (staff ? (
                            <p className="text-zinc-400">New alerts will appear here automatically.</p>
                          ) : (
                            <p className="text-zinc-400">
                              {data.actor.areas.length
                                ? 'Choose Report alert to ask for help.'
                                : 'Contact the event desk for help.'}
                            </p>
                          ))
                        )}
                      </div>
                    )}
                  </Card>
                </>
              )}
            </>
          )}
        </fieldset>
      )}
    </>
  );
}
