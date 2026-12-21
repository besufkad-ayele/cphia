'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { StaffingHistory } from './history';
import { Coverage, ShiftReports } from './coverage';
import { coverage } from '@/app/lib/tracking/automation';
import { Rehearsal, FollowUp } from './rehearsal';
import { needsAttention, alertKey } from '@/app/lib/tracking/model';
import { Bell, Maximize2, Minimize2 } from 'lucide-react';
import { RolePreview, previewRole } from './role-preview';
import {
  canRequest,
  clock,
  colors,
  complete,
  state,
  type Board,
  type Row,
  type Zone,
  type BoardZone,
} from '@/app/lib/tracking/model';
import { useBoard } from './client';
import { Banner, controlClass, Field, PageHeader } from '@/components/admin/console';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import 'leaflet/dist/leaflet.css';
import './tracking.css';
import { dimensions, validPolygon, zoneColor } from '@/app/lib/tracking/geometry';
import { eventDay, overlapWarnings, within } from '@/app/lib/tracking/zones';
import { ZonePanel } from './zone-panel';
import { Health, LeadAttention, Presets } from './attention';
const outline = buttonVariants({ variant: 'outline', size: 'lg' });
const primary = cn(buttonVariants(), 'h-11');
const fieldLabels = {
  space: 'Team',
  role: 'Role',
  sector: 'Sector',
  venue: 'Venue',
  shift: 'Shift',
  status: 'Status',
};
const MapView = dynamic(() => import('./map'), { ssr: false, loading: () => <p>Preparing map…</p> });
const tabs = ['Overview', 'Map', 'Location checks', 'History', 'Settings'];
const fields = ['space', 'role', 'sector', 'venue', 'shift', 'status'] as const;
const timing = {
  interval: 'Interval · min',
  first: 'First reminder · min',
  second: 'Second reminder · min',
  deadline: 'Flag missed · min',
  escalation: 'Escalate · min',
  accuracy: 'Maximum uncertainty · m',
  retention: 'Retention · days',
  breakLimit: 'Review break after · min',
  moving: 'Moving · seconds', stationary: 'Stationary · seconds',
  stale: 'Stale after · min', grace: 'Outside reminder · min',
  captain: 'Outside → captain · min', supervisor: 'Outside → supervisor · min',
};
function badge(status: string) {
  return (
    <span className="flex items-center gap-2 text-xs">
      <i className="size-2.5 rounded-full" style={{ background: colors[status] || '#94a3b8' }} />
      {status}
    </span>
  );
}
async function exportData(data: Board) {
  const { Workbook } = await import('exceljs');
  const book = new Workbook(),
    sheet = book.addWorksheet('Location checks');
  sheet.addRow([
    'Person',
    'ID',
    'Role',
    'Team',
    'Shift',
    'Expected',
    'Completed',
    'Missed deadline',
    'Outside',
    'Completion %',
  ]);
  const groups = new Map<string, Board['history']>();
  for (const c of data.history) {
    if (c.result === 'Excused') continue;
    const g = groups.get(c.member) || [];
    g.push(c);
    groups.set(c.member, g);
  }
  for (const checks of groups.values()) {
    const r = checks[0],
      done = checks.filter(complete).length;
    sheet.addRow([
      r.name,
      r.code,
      r.role,
      r.space,
      r.shift,
      checks.length,
      done,
      checks.filter((c) => data.now >= c.flag && (!complete(c) || c.received! >= c.flag)).length,
      checks.filter((c) => c.result === 'Outside').length,
      Math.round((100 * done) / checks.length),
    ]);
  }
  sheet.columns.forEach((c) => (c.width = 23));
  sheet.getRow(1).font = { bold: true };
  const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'location-checks.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function TrackingDesk({ children, leadership = false }: { children: ReactNode; leadership?: boolean }) {
  const params = useSearchParams();
  const tab = leadership ? (params.get('tab') === 'checks' ? 'Location checks' : 'Map') :
    tabs[['', 'map', 'checks', 'history', 'settings'].indexOf(params.get('tab') || '')] || 'Overview';
  function setTab(t: string) {
    const u = new URL(window.location.href);
    u.searchParams.delete('preview');
    if (t === 'Overview') u.searchParams.delete('tab');
    else u.searchParams.set('tab', t === 'Location checks' ? 'checks' : t.toLowerCase());
    window.history.replaceState(null, '', u);
  }
  return (
    <>
      <nav
        className="mb-6 flex gap-2 overflow-x-auto rounded-2xl border border-white/10 bg-black/35 p-1 sm:grid sm:grid-cols-5"
        aria-label="Live floor"
      >
        {tabs.filter(t => !leadership || t === 'Map' || t === 'Location checks').map((t) => (
          <button
            className={cn(
              'flex-1 cursor-pointer rounded-xl px-3 py-2.5 text-sm font-medium whitespace-nowrap transition sm:px-1 sm:whitespace-normal',
              tab === t ? 'bg-[#e7c15a]/15 text-[#e7c15a]' : 'text-zinc-300 hover:bg-white/5',
            )}
            key={t}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t === 'Overview' ? 'Live overview' : t}
          </button>
        ))}
      </nav>
      {tab === 'Overview' ? children : <Panel key={tab} tab={tab} />}
    </>
  );
}
function Panel({ tab }: { tab: string }) {
  const preview = useSearchParams().get('preview');
  const {
    data: d,
    send,
    refresh,
    message,
    error,
    busy,
    setMessage,
    connected,
  } = useBoard('desk', tab === 'History', tab === 'Map' || tab === 'Location checks');
  useEffect(() => {
    setMessage('');
    setWall(false);
  }, [preview, setMessage]);
  const [quick, setQuick] = useState('Deployed');
  const [alertsOpen, openAlerts] = useState(false);
  const [wall, setWall] = useState(false);
  useEffect(() => {
    if (!wall) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWall(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [wall]);
  const [showFilters, setShowFilters] = useState(false);
  const [selected, select] = useState(''),
    [query, search] = useState(''),
    [filter, setFilter] = useState<Record<string, string>>({});
  const activeFilters = Object.values(filter).filter(Boolean).length;
  const [draw, setDraw] = useState<Zone | null>(null),
    [polygon, setPolygon] = useState(false),
    [collapsed, toggle] = useState(false);
  const [spaces, setSpaces] = useState<{ id: string; name: string }[]>([]);
  const zoneTools = !!d && tab === 'Map' && (d.manage || !!d.propose);
  useEffect(() => {
    if (!zoneTools) return;
    let active = true;
    // Every active operational space this account may use, including ones with no shift yet.
    fetch('/api/tracking?view=desk&spaces=1', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => active && Array.isArray(x?.spaces) && setSpaces(x.spaces))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [zoneTools]);
  if (!d)
    return (
      <div className="py-8 text-zinc-300">
        {error || 'Loading location checks…'}{' '}
        {error && (
          <button className={outline} onClick={refresh}>
            Retry
          </button>
        )}
      </div>
    );
  if (
    d.sample &&
    tab === 'Location checks' &&
    preview &&
    (preview === 'register' || preview.startsWith('practice-'))
  )
    return <Rehearsal board={d} view={preview} send={send} busy={busy} message={message} />;
  if (d.sample && preview && tab === 'Location checks') return <RolePreview board={d} roleKey={preview} />;
  const boardTab = tab === 'Map' || tab === 'Location checks';
  const group = (r: Row) =>
    ['Inside', 'No boundary', 'Verified in person'].includes(r.status)
      ? 'Verified'
      : ['Missed', 'Escalated'].includes(r.status)
        ? 'Missed / escalated'
        : ['Pending', 'Outside'].includes(r.status)
          ? r.status
          : 'Other';
  const roster = d.rows.filter((r) => !d.scoped || r.person !== d.self);
  const matches = (r: Row, key: string) =>
    key === 'Deployed' || (key === 'Needs attention' ? needsAttention(r) : group(r) === key);
  const alerts = roster.filter(needsAttention);
  const seen = new Set(d.seen || []);
  const unread = alerts.filter((r) => !seen.has(alertKey(r))).length;
  const filtered = roster.filter(
    (r) =>
      [r.name, r.code].join(' ').toLowerCase().includes(query.toLowerCase()) &&
      fields.every((k) => !filter[k] || filter[k] === r[k]),
  );
  const rows = filtered
    .filter((r) => matches(r, quick))
    .sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)));
  const eligible = rows.filter((r) => canRequest(r, d.now));
  const chosen = rows.find((r) => r.id === selected);
  const counts = ['Deployed', 'Verified', 'Pending', 'Outside', 'Missed / escalated', 'Other'].map(
    (label) => [label, filtered.filter((r) => matches(r, label)).length] as const,
  );
  const presets = d.presets || [];
  const focusRow = (r: Row) => {
    setFilter({});
    search('');
    setQuick('Deployed');
    select(r.id);
    openAlerts(false);
    requestAnimationFrame(() =>
      document
        .getElementById(tab === 'Map' ? 'live-map' : 'live-person')
        ?.scrollIntoView({ block: 'center' }),
    );
  };
  const invalidShape =
    draw &&
    (polygon ? !validPolygon(draw) : draw.points.length !== 1 || draw.radius < 10 || draw.radius > 20000);
  const spaceNames = new Map([...d.rows.map((r) => [r.team, r.space] as const), ...spaces.map((x) => [x.id, x.name] as const)]);
  const spaceChoices = spaces.length ? spaces : [...new Map(d.rows.map((r) => [r.team, { id: r.team, name: r.space }])).values()];
  const liveZone = (z: BoardZone) => (z.state ?? 'active') === 'active';
  const parents = (team: string) => d.zones.filter((z) => z.team === team && z.kind !== 'sub' && liveZone(z));
  const proposing = !!draw && !d.manage;
  const parentZone = draw?.parent ? d.zones.find((z) => z.id === draw.parent) : undefined;
  const outsideParent = !!draw && d.propose === 'sub' && !!draw.points.length && !invalidShape && (!parentZone || !within(draw, parentZone));
  const draftWarnings = draw && draw.points.length && !invalidShape ? overlapWarnings(draw, d.zones, d.now) : [];
  const mapZones = d.zones.filter((z) => ['active', 'proposed', 'endorsed'].includes(z.state ?? 'active'));
  const startZone = (team: string): Zone => {
    const base = { team, name: '', radius: d.propose === 'sub' ? 25 : 70, points: [], id: '' };
    return d.propose === 'sub' ? { ...base, kind: 'sub', parent: parents(team)[0]?.id, day: eventDay(d.now) } : base;
  };
  const begin = (zone: Zone) => {
    setMessage('');
    setPolygon(zone.points.length >= 3);
    setDraw(zone);
    requestAnimationFrame(() => document.getElementById('zone-form')?.scrollIntoView({ block: 'start' }));
  };
  const request = (people: Row[]) => {
    const ids = people.filter((r) => canRequest(r, d.now)).map((r) => r.id);
    if (!ids.length) return setMessage('No eligible personnel in this selection.');
    if (ids.length === 1 || confirm('Request a new location from ' + ids.length + ' people?'))
      void send({ action: 'request', ids });
  };
  return (
    <section
      className={cn(
        'live-desk grid min-w-0 grid-cols-1 content-start gap-4 text-sm',
        wall && 'fixed inset-0 z-[9000] overflow-auto bg-zinc-950 p-4',
      )}
    >
      <PageHeader
        kicker="LIVE"
        title={
          d.scoped && boardTab
            ? tab === 'Map'
              ? 'My team map'
              : 'My team'
            : tab === 'Map'
              ? 'Live map'
              : tab
        }
        description={
          tab === 'Map'
            ? 'Addis International Convention Center (AICC)'
            : tab === 'History'
              ? 'Review past location checks and responses.'
              : tab === 'Settings'
                ? 'Set location check timing, accuracy and data retention.'
                : 'Monitor check deadlines and request location updates.'
        }
      >
        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
          {clock(d.now)} EAT
          {connected ? <span className="text-emerald-300">● Updates connected</span> : 'Refreshes every 15s'}
          {boardTab && (
            <>
              <button className={outline} aria-expanded={alertsOpen} onClick={() => openAlerts(!alertsOpen)}>
                <Bell size={15} /> Alerts ({unread})
              </button>
              <button className={outline} aria-pressed={wall} onClick={() => setWall(!wall)}>
                {wall ? <Minimize2 /> : <Maximize2 />}
                {wall ? 'Exit full screen' : 'Full screen desk'}
              </button>
            </>
          )}
          {d.sample && (
            <button className={outline} onClick={() => previewRole('register')}>
              Practice shift
            </button>
          )}
          {d.sample && (
            <button onClick={() => previewRole('volunteer')} className={outline}>
              Preview roles
            </button>
          )}
          <button className={outline} onClick={refresh}>
            Refresh
          </button>
        </div>
      </PageHeader>
      {d.sample && (
        <Banner message="Demo mode · Simulated personnel and practice zones. GPS and notifications are off." />
      )}
      {tab === 'Location checks' && d.lead && <LeadAttention d={d} send={send} busy={busy} select={focusRow} />}
      {tab === 'Map' && !d.scoped && <Health d={d} />}
      {boardTab && alertsOpen && (
        <Card>
          <CardHeader>
            <CardTitle>Needs attention · {alerts.length}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {alerts.map((r) => (
              <button
                key={r.id}
                className="flex flex-wrap justify-between gap-2 rounded-lg bg-white/5 p-3 text-left hover:bg-white/10"
                onClick={() => focusRow(r)}
              >
                <span>
                  {!seen.has(alertKey(r)) && <span className="text-amber-300">● New · </span>}
                  {r.name} · {r.space}
                </span>
                <span className="text-amber-200">
                  {r.status}
                  {r.pending?.inPerson ? ' · In-person requested' : ''}
                </span>
              </button>
            ))}
            {!alerts.length && <p>All clear.</p>}
            <button className={outline} disabled={!unread || busy} onClick={() => send({ action: 'seen' })}>
              Mark all as read
            </button>
          </CardContent>
        </Card>
      )}
      {message && (
        <div role="status">
          <Banner message={message} />
        </div>
      )}
      {tab === 'Settings' ? (
        !d.manage ? (
          <p>Location management permission required.</p>
        ) : (
          <>
          <Presets d={d} send={send} busy={busy} />
          <Card>
            <form
              className="grid gap-4 px-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send({
                  action: 'settings',
                  settings: Object.fromEntries(
                    Array.from(new FormData(e.currentTarget), ([k, v]) => [k, Number(v)]),
                  ),
                });
              }}
            >
              {Object.entries(timing).map(([k, label]) => (
                <Field key={k} label={label}>
                  <input
                    className={controlClass}
                    required
                    type="number"
                    min={1}
                    name={k}
                    defaultValue={d.settings[k as keyof typeof timing]}
                  />
                </Field>
              ))}
              <p className="text-sm text-zinc-400 sm:col-span-2">
                Keep each list of times in increasing order. Attendance never changes automatically.
              </p>
              <button className={primary} disabled={busy}>
                Save settings
              </button>
            </form>
          </Card>
          </>
        )
      ) : tab === 'History' ? (
        <>
          <ShiftReports data={d} />
          <StaffingHistory data={d} />
          {d.manage && (
            <Card>
              <details className="px-4">
                <summary className="cursor-pointer font-medium">
                  Zone change history ({d.zoneChanges?.length ?? 0})
                </summary>
                <div className="max-h-80 overflow-auto">
                  {d.zoneChanges?.map((entry, i) => {
                    const z = (entry.after ?? entry.before)!;
                    return (
                      <details className="border-t border-white/10 py-3" key={i}>
                        <summary className="cursor-pointer">
                          {entry.action} · {z.name} · {entry.actor} ·{' '}
                          {new Date(entry.at).toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa' })} EAT
                        </summary>
                        {[entry.before, entry.after].map(
                          (v, j) =>
                            v && (
                              <div key={j} className="mt-2 break-words text-xs text-zinc-300">
                                {j ? 'After' : 'Before'} · {v.name} · {v.team} ·{' '}
                                {v.kind === 'sub' ? 'Captain posting' : 'Boundary'} · {v.status ?? 'active'} ·{' '}
                                {v.locked ? 'Locked' : 'Unlocked'} · {zoneColor(v)} · {dimensions(v)}
                                <br />
                                {v.points.map((p) => p.lat.toFixed(6) + ', ' + p.lng.toFixed(6)).join(' / ')}
                              </div>
                            ),
                        )}
                      </details>
                    );
                  })}
                  {!d.zoneChanges?.length && <p className="mt-3 text-zinc-400">No recorded changes.</p>}
                </div>
              </details>
            </Card>
          )}
          <Card>
            <CardContent className="flex flex-wrap justify-between gap-2">
              <input
                className={cn(controlClass, 'sm:max-w-sm')}
                aria-label="Search history"
                placeholder="Search history"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {d.exportable && (
                <button
                  className={outline}
                  disabled={busy}
                  onClick={async () => {
                    if (await send({ action: 'export' }))
                      await exportData(d).catch(() => setMessage('Export failed.'));
                  }}
                >
                  Export all · Excel
                </button>
              )}
            </CardContent>
          </Card>
          <Card className="min-w-0 px-2">
            <Table>
              <TableHeader>
                <TableRow>
                  {[
                    'Person',
                    'Team',
                    'Check',
                    'Due · EAT',
                    'Received',
                    'Outcome',
                    'Accuracy',
                    ...(d.manage ? ['Admin review'] : []),
                  ].map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.history
                  .filter((c) =>
                    [c.name, c.code, c.space, c.role].join(' ').toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        {c.name}
                        <small>{c.role}</small>
                      </TableCell>
                      <TableCell>{c.space}</TableCell>
                      <TableCell>{c.kind}</TableCell>
                      <TableCell>
                        {new Date(c.due).toLocaleDateString('en-GB', { timeZone: 'Africa/Addis_Ababa' })} ·{' '}
                        {clock(c.due)}
                      </TableCell>
                      <TableCell>
                        {c.received ? clock(c.received) : '—'} {c.delayed ? 'Delayed' : ''}
                      </TableCell>
                      <TableCell>
                        {badge(state(c, d.now))}
                        {complete(c) && c.received! >= c.flag && c.result !== 'Excused' && 'Late'}
                      </TableCell>
                      <TableCell>{c.accuracy != null ? '±' + Math.ceil(c.accuracy) + ' m' : '—'}</TableCell>
                      {d.manage && (
                        <TableCell>
                          <button
                            className={outline}
                            onClick={() => {
                              const note = prompt(
                                'Record the verification outcome. Attendance changes must be made separately.',
                                c.review || '',
                              );
                              if (note) void send({ action: 'review', check: c.id, note });
                            }}
                          >
                            {c.review ? 'Edit review' : 'Review'}
                          </button>
                          {c.review && (
                            <small className="max-w-60 whitespace-normal break-words">{c.review}</small>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </Card>
        </>
      ) : (
        <>
          <LeadTools lead={!!d.lead} show={tab === 'Location checks'} label="Filters and bulk requests">
          <div className="grid grid-cols-3 gap-3 xl:grid-cols-6">
            {counts.map(([label, n], idx) => (
              <button
                key={label}
                aria-pressed={quick === label}
                onClick={() => {
                  setQuick(quick === label ? 'Deployed' : label);
                  select('');
                }}
                className={cn(
                  'rounded-xl text-left transition hover:ring-1 hover:ring-amber-200',
                  quick === label && 'ring-1 ring-[#e7c15a]',
                )}
              >
                <Card className="h-full min-w-0">
                  <CardHeader className="px-3 sm:px-4">
                    <CardTitle
                      className={cn(
                        'text-2xl tabular-nums sm:text-3xl',
                        [
                          'text-white',
                          'text-emerald-300',
                          'text-[#e7c15a]',
                          'text-rose-300',
                          'text-rose-300',
                          'text-zinc-200',
                        ][idx],
                      )}
                    >
                      {n}
                    </CardTitle>
                    <p className="text-xs text-zinc-400 sm:text-sm">{label}</p>
                  </CardHeader>
                </Card>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className={quick === 'Needs attention' ? primary : outline}
              aria-pressed={quick === 'Needs attention'}
              onClick={() => setQuick(quick === 'Needs attention' ? 'Deployed' : 'Needs attention')}
            >
              Needs attention ({filtered.filter(needsAttention).length})
            </button>
            {!!presets.length && (
              <select
                aria-label="Saved filters"
                value=""
                className={cn(controlClass, 'w-auto max-w-full')}
                onChange={(e) => {
                  const { name, ...values } = presets[Number(e.target.value)];
                  setFilter(values);
                  setQuick('Deployed');
                  search('');
                }}
              >
                <option value="" disabled>
                  Saved filters
                </option>
                {presets.map((p, i) => (
                  <option key={i} value={i}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {activeFilters > 0 && (
              <button
                className={outline}
                disabled={busy || presets.length >= 12}
                onClick={() => {
                  const name = prompt(
                    'Name this filter (team, role, sector, venue, shift and status).',
                  )?.trim();
                  if (name) void send({ action: 'presets', presets: [...presets, { ...filter, name }] });
                }}
              >
                Save filters
              </button>
            )}
            {(quick !== 'Deployed' || activeFilters > 0 || query) && (
              <button
                className={outline}
                onClick={() => {
                  setFilter({});
                  setQuick('Deployed');
                  search('');
                }}
              >
                Reset view
              </button>
            )}
            <span className="text-xs text-zinc-400">
              {rows.length} of {roster.length} people
            </span>
          </div>
          <Card>
            <CardContent className="grid grid-cols-2 items-end gap-3 min-[540px]:grid-cols-[minmax(0,1fr)_auto_auto]">
              <Field label="Personnel">
                <input
                  className={controlClass}
                  aria-label="Search personnel"
                  placeholder="Name or ID"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </Field>
              <button
                className={cn(outline, 'h-11')}
                aria-expanded={showFilters}
                onClick={() => setShowFilters(!showFilters)}
              >
                {showFilters ? 'Hide filters' : 'Filters'}
                {activeFilters > 0 && ' (' + activeFilters + ')'}
              </button>
              {d.request && (
                <button
                  className={cn(primary, 'col-span-2 min-[540px]:col-span-1')}
                  disabled={busy || !eligible.length}
                  onClick={() => request(eligible)}
                >
                  Request locations ({eligible.length})
                </button>
              )}
              {showFilters && (
                <div className="col-span-full grid grid-cols-2 gap-3 border-t border-white/10 pt-3 sm:grid-cols-3 xl:grid-cols-6">
                  {fields.map((k) => (
                    <Field key={k} label={fieldLabels[k]}>
                      <select
                        className={controlClass}
                        value={filter[k] || ''}
                        onChange={(e) => setFilter({ ...filter, [k]: e.target.value })}
                      >
                        <option value="">
                          All {k === 'space' ? 'teams' : k === 'status' ? 'statuses' : k + 's'}
                        </option>
                        {[...new Set(d.rows.map((r) => r[k]).filter(Boolean))].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </Field>
                  ))}
                  {presets.map((p, i) => (
                    <button
                      key={i}
                      className={outline}
                      disabled={busy}
                      onClick={() => {
                        if (confirm('Remove saved filter ' + p.name + '?'))
                          void send({ action: 'presets', presets: presets.filter((_, j) => j !== i) });
                      }}
                    >
                      Remove {p.name}
                    </button>
                  ))}
                  {activeFilters > 0 && (
                    <button className={cn(outline, 'justify-self-start')} onClick={() => setFilter({})}>
                      Clear filters
                    </button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
          </LeadTools>
          <Coverage data={d} send={send} busy={busy} />
          {tab === 'Map' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span>
                  ● Volunteer　◆ Zone captain　★ Supervisor　·　
                  {d.sample ? 'Simulated movement' : 'Last received GPS · opt-in foreground updates'}
                </span>
                <button className={outline} onClick={() => toggle(!collapsed)}>
                  {collapsed ? 'Show roster' : 'Hide roster'}
                </button>
                {(d.manage || d.propose) && !draw && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!!d.zoneReviews && (
                      <button
                        className={outline}
                        onClick={() => document.getElementById('zone-panel')?.scrollIntoView({ block: 'start' })}
                      >
                        Zone reviews ({d.zoneReviews})
                      </button>
                    )}
                    {d.manage && <select
                      aria-label="Edit saved zone"
                      className={cn(controlClass, 'w-auto max-w-full')}
                      value=""
                      onChange={(e) => {
                        const z = d.zones.find((v) => v.id === e.target.value);
                        if (z) begin(z);
                      }}
                    >
                      <option value="">Edit saved zone…</option>
                      {d.zones.filter((z) => ['active', 'inactive'].includes(z.state ?? 'active')).map((z) => (
                        <option key={z.id} disabled={z.locked} value={z.id}>
                          {z.name}
                          {z.locked ? ' · Locked' : ''}
                        </option>
                      ))}
                    </select>}
                    <button
                      className={d.manage ? outline : primary}
                      disabled={!spaceChoices.length || (d.propose === 'sub' && !spaceChoices.some((x) => parents(x.id).length))}
                      title={d.propose === 'sub' && !spaceChoices.some((x) => parents(x.id).length) ? 'Your space needs an active zone first.' : undefined}
                      onClick={() => {
                        const team = (chosen && spaceNames.has(chosen.team) ? chosen.team : undefined) ??
                          (d.propose === 'sub' ? spaceChoices.find((x) => parents(x.id).length)?.id : spaceChoices[0]?.id);
                        if (team) begin(startZone(team));
                      }}
                    >
                      {d.manage ? 'Draw zone' : d.propose === 'sub' ? 'Propose a posting' : 'Propose a zone'}
                    </button>
                  </div>
                )}
              </div>
              {draw && (
                <Card id="zone-form" className="scroll-mt-20">
                  <CardHeader>
                    <CardTitle>
                      {proposing
                        ? d.propose === 'sub'
                          ? 'Propose a captain posting'
                          : draw.replaces
                            ? 'Propose a change · ' + (d.zones.find((z) => z.id === draw.replaces)?.name ?? '')
                            : 'Propose a zone'
                        : draw.id
                          ? 'Edit zone'
                          : 'New zone'}{' '}
                      · Preview
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2">
                      Color
                      <input
                        type="color"
                        className="h-10 w-12 cursor-pointer"
                        value={zoneColor(draw)}
                        onChange={(e) => setDraw({ ...draw, color: e.target.value })}
                      />
                    </label>
                    <select
                      className={cn(controlClass, 'w-auto max-w-full')}
                      aria-label="Zone team"
                      value={draw.team}
                      disabled={!!draw.replaces}
                      onChange={(e) =>
                        setDraw({ ...draw, team: e.target.value, parent: d.propose === 'sub' ? parents(e.target.value)[0]?.id : draw.parent })
                      }
                    >
                      {!spaceChoices.some((x) => x.id === draw.team) && (
                        <option value={draw.team}>Inactive team</option>
                      )}
                      {spaceChoices
                        .filter((x) => d.propose !== 'sub' || parents(x.id).length)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                    </select>
                    {d.propose === 'sub' && !d.manage && (
                      <>
                        <select
                          className={cn(controlClass, 'w-auto max-w-full')}
                          aria-label="Inside zone"
                          value={draw.parent ?? ''}
                          onChange={(e) => setDraw({ ...draw, parent: e.target.value })}
                        >
                          {parents(draw.team).map((z) => (
                            <option key={z.id} value={z.id}>
                              Inside {z.name}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-2">
                          Day
                          <input
                            type="date"
                            className={cn(controlClass, 'w-auto')}
                            min={eventDay(d.now)}
                            value={draw.day ?? eventDay(d.now)}
                            onChange={(e) => setDraw({ ...draw, day: e.target.value })}
                          />
                        </label>
                      </>
                    )}
                    <input
                      className={cn(controlClass, 'w-auto max-w-full')}
                      aria-label="Zone name"
                      maxLength={64}
                      placeholder="Zone name"
                      value={draw.name}
                      onChange={(e) => setDraw({ ...draw, name: e.target.value })}
                    />
                    {d.propose !== 'sub' && (
                      <label className="flex items-center gap-2" title="Readings this close outside the edge count as Uncertain, not Outside. Use for halls with weak GPS.">
                        Indoor allowance
                        <input
                          type="number"
                          min={0}
                          max={150}
                          step={5}
                          className={cn(controlClass, 'w-24')}
                          aria-label="Indoor allowance in metres"
                          value={draw.indoor ?? 0}
                          onChange={(e) => setDraw({ ...draw, indoor: Math.max(0, Math.min(150, Number(e.target.value) || 0)) })}
                        />
                        m
                      </label>
                    )}
                    <select
                      className={cn(controlClass, 'w-auto max-w-full')}
                      aria-label="Shape"
                      value={polygon ? 'Polygon' : 'Circle'}
                      onChange={(e) => {
                        setPolygon(e.target.value === 'Polygon');
                        setDraw({ ...draw, points: [], radius: 70 });
                      }}
                    >
                      <option>Circle</option>
                      <option>Polygon</option>
                    </select>
                    {!polygon && (
                      <label>
                        Radius (m){' '}
                        <input
                          className={cn(controlClass, 'w-24')}
                          type="number"
                          min={10}
                          max={20000}
                          value={draw.radius || ''}
                          onChange={(e) => setDraw({ ...draw, radius: Number(e.target.value) })}
                        />
                      </label>
                    )}
                    {polygon && draw.points.length > 0 && (
                      <select
                        className={cn(controlClass, 'w-auto')}
                        aria-label="Remove corner"
                        value=""
                        onChange={(e) =>
                          setDraw({
                            ...draw,
                            points: draw.points.filter((_, i) => i !== Number(e.target.value)),
                          })
                        }
                      >
                        <option value="" disabled>
                          Remove corner…
                        </option>
                        {draw.points.map((_, i) => (
                          <option key={i} value={i}>
                            Corner {i + 1}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      className={primary}
                      disabled={busy || !draw.name.trim() || !!invalidShape || outsideParent}
                      onClick={async () => {
                        const zone = proposing
                          ? {
                              name: draw.name, team: draw.team, points: draw.points, radius: draw.radius, color: draw.color,
                              indoor: d.propose === 'sub' ? undefined : draw.indoor,
                              parent: d.propose === 'sub' ? draw.parent : undefined,
                              day: d.propose === 'sub' ? draw.day : undefined,
                              replaces: draw.replaces,
                            }
                          : draw;
                        if (await send({ action: proposing ? 'proposeZone' : 'zone', zone })) setDraw(null);
                      }}
                    >
                      {proposing ? 'Submit for review' : 'Save zone'}
                    </button>
                    <button
                      className={outline}
                      disabled={busy}
                      onClick={() => {
                        setDraw(null);
                        setMessage('');
                      }}
                    >
                      Cancel
                    </button>
                    <small className="w-full">
                      Drag ✥ to move the zone.{' '}
                      {polygon
                        ? 'Click to append a corner, drag a number to move it or tap + to split an edge. Use 3–100 corners.'
                        : 'Click the map to set the center or drag ↔ to resize (10–20,000 m).'}{' '}
                      {proposing
                        ? d.propose === 'sub'
                          ? 'Your supervisor reviews it, then an administrator approves it. It ends with the chosen day and only adds an Off posting marker for your volunteers.'
                          : 'An administrator reviews it. Nothing changes until it is approved.'
                        : 'Saved changes apply to future readings.'}
                    </small>
                    {outsideParent && (
                      <p className="text-rose-300">Keep the posting inside {parentZone?.name ?? 'its zone'}.</p>
                    )}
                    {draftWarnings.length > 0 && (
                      <p className="text-amber-200">⚠ Overlaps {draftWarnings.map((z) => z.name).join(', ')}. You can still submit.</p>
                    )}
                    {invalidShape && polygon && draw.points.length >= 3 && (
                      <p className="text-rose-300">
                        Separate overlapping corners and uncross edges before saving.
                      </p>
                    )}
                    {message && (
                      <p role="status" className="text-amber-200">
                        {message}
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}
              <div
                id="live-map"
                className={'grid gap-3 ' + (!collapsed ? 'lg:grid-cols-[minmax(0,1fr)_280px]' : '')}
              >
                <MapView
                  sample={d.sample}
                  onRequest={d.request && !busy ? (r) => request([r]) : undefined}
                  groups={coverage(d.rows, d.targets ?? {}, d.now, d.settings)}
                  rows={rows}
                  zones={mapZones}
                  selected={selected}
                  onSelect={select}
                  draw={draw}
                  polygon={polygon}
                  change={setDraw}
                />
                {!collapsed && (
                  <Card className="min-w-0 gap-2">
                    <CardHeader>
                      <CardTitle>Personnel · {rows.length}</CardTitle>
                    </CardHeader>
                    <CardContent className="max-h-[420px] overflow-y-auto">
                      {rows.map((r) => (
                        <button
                          className="w-full cursor-pointer rounded-xl border border-transparent p-3 text-left transition hover:bg-white/5 aria-pressed:border-[#e7c15a]/40 aria-pressed:bg-[#e7c15a]/10"
                          key={r.id}
                          aria-pressed={r.id === selected}
                          onClick={() => select(r.id)}
                        >
                          <b>{r.name}</b>
                          <small>
                            {r.role} · {r.space}
                          </small>
                          <span className="flex justify-between text-xs text-zinc-300">
                            <span>
                              {badge(r.status)}
                              {r.posting && <span className="ml-1 rounded bg-amber-400/15 px-1.5 py-0.5 text-amber-200">{r.posting}</span>}
                            </span>
                            {r.last?.fix ? clock(r.last.fix.captured) : '—'}
                          </span>
                        </button>
                      ))}
                      {!rows.length && 'No personnel match this view.'}
                    </CardContent>
                  </Card>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {Object.keys(colors).map((k) => (
                  <span key={k}>{badge(k)}</span>
                ))}
                {badge('Unavailable')}
              </div>
              <div id="zone-panel" className="grid scroll-mt-20 gap-4">
                <ZonePanel
                  d={d}
                  send={send}
                  busy={busy}
                  editing={!!draw}
                  spaces={spaceNames}
                  onEdit={begin}
                  onChange={(z) =>
                    begin({
                      team: z.team, name: z.name, points: z.points, radius: z.radius, color: z.color,
                      id: '', replaces: z.id,
                    })
                  }
                />
              </div>
            </>
          )}
          {tab === 'Location checks' && (
            <p className="text-sm text-zinc-400">
              Remind at {d.settings.first} and {d.settings.second} minutes · Flag at {d.settings.deadline} ·
              Escalate at {d.settings.escalation}. Verify separately before any attendance decision.
            </p>
          )}
          {tab === 'Location checks' && (
            <LeadTools lead={!!d.lead} show label="All check deadlines">
            <Card className="min-w-0 px-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    {['Name', 'Status', 'Due', 'Flag', 'Escalate', 'Next', ''].map((h) => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!rows.length && (
                    <TableRow>
                      <TableCell colSpan={7}>No personnel match this view.</TableCell>
                    </TableRow>
                  )}
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <button
                          className={outline}
                          onClick={() => {
                            select(r.id);
                            requestAnimationFrame(() =>
                              document.getElementById('live-person')?.scrollIntoView({ block: 'center' }),
                            );
                          }}
                        >
                          {r.name}
                        </button>
                        <small>
                          {r.role} · {r.space}
                        </small>
                      </TableCell>
                      <TableCell>
                        {badge(r.status)}
                        {r.pending?.inPerson && <p className="text-amber-200">In-person requested</p>}
                        {r.pending && r.status === 'Pending' && d.now >= r.pending.reminders[0] && (
                          <small>
                            {d.now >= r.pending.reminders[1] ? 'Final reminder' : 'First reminder'}
                          </small>
                        )}
                      </TableCell>
                      {[r.pending?.due, r.pending?.flag, r.pending?.escalate, r.next].map((v, i) => (
                        <TableCell key={i}>{v ? clock(v) : '—'}</TableCell>
                      ))}
                      <TableCell>
                        {d.request && (
                          <button
                            className={outline}
                            disabled={busy || !canRequest(r, d.now)}
                            onClick={() => request([r])}
                          >
                            {canRequest(r, d.now) ? 'Request' : r.pending ? 'Pending' : 'Unavailable'}
                          </button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
            </LeadTools>
          )}
          {chosen && (
            <Card id="live-person" className="grid gap-3 px-4" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between">
                <b>
                  {chosen.name} · {chosen.code} · {chosen.role}
                </b>
                {badge(chosen.status)}
              </div>
              {(d.manage || d.scoped) && chosen.person !== d.self && (
                <FollowUp row={chosen} send={send} busy={busy} />
              )}
              {chosen.pending?.inPerson && (
                <p className="text-amber-200">
                  In-person verification requested. Contact this person to arrange it.
                </p>
              )}
              <p>
                {chosen.space} · {chosen.venue} · {chosen.shift} · {clock(chosen.start)}–{clock(chosen.end)}{' '}
                EAT · {chosen.duty}
              </p>
              <small>
                Team leads ·{' '}
                {d.rows
                  .filter((x) => x.team === chosen.team && x.role !== 'Volunteer')
                  .map((x) => x.name)
                  .join(', ') || '—'}
              </small>
              {chosen.last?.fix && (
                <p>
                  Last GPS at {clock(chosen.last.fix.captured)} ·{' '}
                  {Math.max(0, Math.floor((d.now - chosen.last.fix.captured) / 60000))} min ago · ±
                  {Math.ceil(chosen.last.fix.accuracy)} m{' '}
                  {chosen.last.distance != null
                    ? ' · ' + Math.abs(chosen.last.distance) + ' m from boundary'
                    : ''}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {d.request && (
                  <button
                    className={outline}
                    disabled={busy || !canRequest(chosen, d.now)}
                    onClick={() => request([chosen])}
                  >
                    Request update
                  </button>
                )}
                {d.manage && (
                  <select
                    className={cn(controlClass, 'w-auto max-w-full')}
                    aria-label="Duty status"
                    value={chosen.duty}
                    onChange={(e) => {
                      if (e.target.value !== 'Checked out' || confirm('End location checks for this shift?'))
                        void send({ id: chosen.id, action: 'duty', duty: e.target.value });
                    }}
                  >
                    {['On duty', 'Break', 'Authorized movement', 'Reassigned', 'Checked out'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                )}
                {!d.sample && !d.scoped && chosen.role === 'Volunteer' && (
                  <a className="p-2 underline" href={'/admin/volunteers/' + chosen.person.slice(2)}>
                    Volunteer profile
                  </a>
                )}
                {d.sample && chosen.pending && (
                  <button
                    className={outline}
                    disabled={busy}
                    onClick={() =>
                      send({ action: 'share', id: chosen.id, check: chosen.pending?.id, consent: true })
                    }
                  >
                    Simulate response
                  </button>
                )}
              </div>
            </Card>
          )}
        </>
      )}
    </section>
  );
}

/** Leads get the attention list first; the full desk tools stay one tap away. */
function LeadTools({ lead, show, label, children }: { lead: boolean; show: boolean; label: string; children: ReactNode }) {
  if (!lead) return <>{children}</>;
  if (!show) return null;
  return (
    <details className="grid gap-4 rounded-2xl border border-white/10 p-3">
      <summary className="cursor-pointer text-sm font-medium">{label}</summary>
      <div className="mt-4 grid gap-4">{children}</div>
    </details>
  );
}
