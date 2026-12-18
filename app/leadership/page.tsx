'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { GraduationCap, LogOut, MapPinned, Siren, Users } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { BrandLogo } from '@/components/brand/brand-logo';
import { Button } from '@/components/ui/button';
import { AlertIndicator, AlertProvider } from '@/components/alerts/indicator';
import { LocationPrompt } from '@/components/tracking/prompt';
import { AlertCenter } from '@/components/alerts/center';
import { Courses } from '@/components/courses/courses';
import { TrackingDesk } from '@/components/tracking/desk';
import { controlClass } from '@/components/admin/console';
import { href } from '@/lib/app-href';
import '../portal/portal.css';

type Shift = {
  id: string; name: string; date: string; start: string; end: string; location: string;
  status: string; marks: Record<string, string>;
};
type Team = {
  id: string; name: string; event: string; shifts: Shift[];
  members: { id: string; name: string; sector: string; code: string; captain: string | null }[];
};
type Desk = {
  name: string; role: string; teams: Team[]; mark: boolean; submit: boolean;
  attendance: boolean; alerts: boolean; courses: boolean; live: boolean;
};

export default function Leadership() {
  return <Suspense fallback={<p>Opening leadership desk…</p>}><AlertProvider practice={false}><Workspace /></AlertProvider></Suspense>;
}

function Workspace() {
  const params = useSearchParams();
  const [desk, setDesk] = useState<Desk>();
  const [teamId, chooseTeam] = useState('');
  const [shiftId, chooseShift] = useState('');
  const [query, search] = useState('');
  const [loadError, setLoadError] = useState('');
  const [error, warn] = useState('');
  const [saving, save] = useState(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    const current = ++version.current;
    try {
      const res = await fetch('/api/leadership', { cache: 'no-store' });
      const body = await res.json();
      if (current !== version.current) return;
      if (res.status === 401) window.location.replace('/admin/login');
      if (!res.ok) throw Error(body.message);
      setLoadError('');
      setDesk(body);
    } catch (e) {
      if (current !== version.current) return;
      setDesk(undefined);
      setLoadError(e instanceof Error ? e.message : 'Roster unavailable.');
    }
  }, []);
  useEffect(() => {
    void load();
    const refresh = () => { if (!document.hidden) void load(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { version.current++; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [load]);

  const team = desk?.teams.find(t => t.id === teamId) ?? desk?.teams[0];
  const shift = team?.shifts.find(s => s.id === shiftId);
  async function update(person: string | null, status: string) {
    if (!shift || saving) return;
    if (!person && !window.confirm('Submit the whole team sheet for review? Unmarked volunteers will be recorded as absent.')) return;
    save(true);
    warn('');
    try {
      const res = await fetch('/api/leadership', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shift: shift.id, person, status }) });
      if (!res.ok) throw Error((await res.json()).message || 'Could not save attendance.');
    } catch (e) { warn(e instanceof Error ? e.message : 'Save failed.'); }
    finally { await load(); save(false); }
  }
  const view = params.get('view');
  // Discard cached learner/incident details when the roster changes during a session.
  const scopeKey = desk?.teams.map(t => [t.id, ...t.members.map(m => m.id + ':' + m.captain)].join(',')).join('|');
  const items = [
    { label: 'My team', icon: Users, url: '/leadership', active: !view && !params.has('tab'), show: true },
    { label: 'Live', icon: MapPinned, url: '/leadership?tab=map', active: params.has('tab'), show: desk?.live },
    { label: 'Alerts', icon: Siren, url: '/leadership?view=alerts', active: view === 'alerts', show: desk?.alerts },
    { label: 'Courses', icon: GraduationCap, url: '/leadership?view=courses', active: view === 'courses', show: desk?.courses },
  ];
  const members = team?.members.filter(m => [m.name,m.code,m.sector,m.captain].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="portal-shell min-h-screen bg-[#101921] text-zinc-100 md:flex">
    <nav aria-label="Leadership" className="fixed inset-x-2 bottom-[calc(.5rem+env(safe-area-inset-bottom))] z-30 flex gap-1 rounded-2xl border border-white/10 bg-zinc-950 p-2 md:sticky md:inset-auto md:top-0 md:h-dvh md:w-40 md:shrink-0 md:flex-col md:rounded-none md:pt-6">
      {items.filter(i => i.show).map(({label,icon:Icon,url,active}) =>
        <Link key={url} href={href(url)} aria-current={active ? 'page' : undefined}
          className="flex flex-1 flex-col items-center gap-2 rounded-xl p-2 text-xs aria-[current=page]:bg-[var(--portal-tint)] aria-[current=page]:text-[var(--portal-accent)] md:flex-none md:flex-row md:p-3 md:text-sm">
          <Icon size={19} aria-hidden />{label}
        </Link>)}
    </nav>
    <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-5 pb-32 sm:px-7">
      <header className="mb-6 flex items-center gap-3">
        <BrandLogo variant="mark" tone="auto" alt="Ethiopia Volunteers" />
        <div className="mr-auto">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{desk?.role.replaceAll('_',' ') || 'Leadership'}</p>
          <h1 className="text-xl font-semibold">{desk?.name}</h1>
        </div>
        <ThemeToggle />
        {desk?.alerts && <AlertIndicator />}
        <a href="/api/admin/logout" className="flex min-h-11 items-center gap-2 text-sm" aria-label="Sign out"><LogOut size={18} /><span className="hidden sm:inline">Sign out</span></a>
      </header>
      {desk?.live && <LocationPrompt view="lead" />}
      {(loadError || error) && <p role="alert" className="mb-4 text-rose-300">{loadError || error} <button className="underline" onClick={() => { warn(''); void load(); }}>Refresh</button></p>}
      {!desk ? !loadError && 'Loading your assignments…' :
        view === 'alerts' && desk.alerts ? <AlertCenter key={scopeKey} desk practice={false} /> :
        view === 'courses' && desk.courses ? <Courses key={scopeKey} desk /> :
        params.has('tab') && desk.live ? <TrackingDesk key={scopeKey} leadership>{null}</TrackingDesk> :
        !team ? <section className="rounded-2xl border border-white/10 bg-black/25 p-6">
          <h2 className="text-xl font-semibold">No current assignments</h2>
          <p className="mt-2 text-sm text-zinc-400">Ask your administrator to assign your roster in Operational Spaces.</p>
        </section> :
        <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">My volunteers · {team.members.length}</h2>
            <Button onClick={() => { warn(''); void load(); }}>Refresh</Button>
          </div>
          <div className="my-5 grid gap-4 text-sm lg:grid-cols-2">
            <label>Operational space<select className={controlClass} value={team.id} onChange={e => { chooseTeam(e.target.value); chooseShift(''); search(''); }}>
              {desk.teams.map(t => <option key={t.id} value={t.id}>{t.event} · {t.name}</option>)}
            </select></label>
            {desk.attendance && <label>Attendance<select className={controlClass} value={shift?.id || ''} onChange={e => chooseShift(e.target.value)}>
              <option value="">{team.shifts.length ? 'Select a shift' : 'No shifts scheduled'}</option>
              {team.shifts.map(s => <option key={s.id} value={s.id}>{s.date} · {s.name} · {s.start.slice(0,5)}</option>)}
            </select></label>}
          </div>
          {shift && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>{shift.location} · {shift.start.slice(0,5)}–{shift.end.slice(0,5)} · {shift.status} · {Object.keys(shift.marks).length} of {team.members.length} marked</p>
            {desk.submit && shift.status === 'open' && <Button disabled={saving} onClick={() => void update(null,'submit')}>Submit sheet</Button>}
          </div>}
          {shift && <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {['present','late','absent','excused'].map(status => <div key={status} className="rounded-xl bg-[var(--portal-tint)] p-3">
              <dt className="text-xs font-medium capitalize">{status}</dt>
              <dd className="text-xl font-semibold">{Object.values(shift.marks).filter(mark => mark === status).length}</dd>
            </div>)}
          </dl>}
          <input type="search" className={controlClass} aria-label="Search assigned volunteers" placeholder="Search by volunteer, ID, sector or captain" value={query} onChange={e => search(e.target.value)} />
          <ul className="mt-4 divide-y divide-white/10">{members?.map(m =>
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div><p className="font-semibold">{m.name}</p><p className="text-sm text-zinc-400">{m.code} · {m.sector}</p>
                {desk.role.includes('supervisor') && <p className="text-sm text-zinc-400">Captain · {m.captain || 'Unassigned'}</p>}</div>
              {shift && (desk.mark && shift.status === 'open' ?
                <label><select className={controlClass} aria-label={'Mark attendance for ' + m.name} disabled={saving} value={shift.marks[m.id] || ''} onChange={e => void update(m.id,e.target.value)}>
                  <option value="" disabled>Mark attendance</option>
                  {['Present','Late','Excused','Absent'].map(v => <option key={v} value={v.toLowerCase()}>{v}</option>)}
                </select></label> : <span className="capitalize">{shift.marks[m.id] || 'Unmarked'}</span>)}
            </li>)}</ul>
          {!members?.length && <p>No matching volunteers.</p>}
        </section>}
    </main>
  </div>;
}
