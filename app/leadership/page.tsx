'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MessageSquare, LockKeyhole } from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/install-app-button';
import { MessageDesk } from '@/components/messages/messages';
import { LeadDrill } from '@/components/drills/drills';
import { SpaceEditor } from '@/components/leadership/space-editor';
import Link from 'next/link';
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GraduationCap,
  LogOut,
  Mail,
  MapPinned,
  Menu,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  RefreshCw,
  ShieldAlert,
  Siren,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { BrandLogo, BrandMark } from '@/components/brand/brand-logo';
import { Button } from '@/components/ui/button';
import { AlertIndicator, AlertProvider } from '@/components/alerts/indicator';
import { LocationPrompt } from '@/components/tracking/prompt';
import { AlertCenter } from '@/components/alerts/center';
import { Courses } from '@/components/courses/courses';
import { LeadPractice } from '@/components/tracking/lead-practice';
import { TrackingDesk } from '@/components/tracking/desk';
import AdminAttendancePage from '@/app/admin/(console)/attendance/page';
import InterviewsPage from '@/app/admin/(console)/interviews/page';
import EvaluationPage from '@/app/admin/(console)/attendance/evaluation/page';
import { controlClass } from '@/components/admin/console';
import { href } from '@/lib/app-href';
import { cn } from '@/lib/utils';

type Shift = {
  id: string; name: string; date: string; start: string; end: string; location: string;
  status: string; marks: Record<string, string>;
};
type Member = {
  id: string; name: string; sector: string; code: string; captain: string | null;
  captainLeadId?: string | null; coverLeadId?: string | null; coverUntil?: string | null;
};
type CaptainSummary = {
  leadId: string; adminId: string; name: string; email: string; role: string; assignedCount: number;
};
type LeadContact = { adminId: string; name: string; email: string; role: string };
type Team = {
  id: string; name: string; event: string; shifts: Shift[];
  members: Member[];
  captains?: CaptainSummary[];
  contacts?: LeadContact[];
};
type Handover = {
  id: string; teamId: string; shiftId: string; category: string; note: string; createdAt: string; authorName: string;
};
type CoverRequest = {
  id: string; teamId: string; requesterLeadId: string; proposedLeadId: string | null;
  untilAt: string; reason: string; status: 'pending' | 'approved' | 'declined'; createdAt: string;
};
type Desk = {
  practiceRole?: 'captain' | 'supervisor' | null;
  captains?: Record<string, { name: string; role: string; assigned: number }[]>;
  liveReason?: string | null; alertReason?: string | null;
  name: string; role: string; adminId?: string; teams: Team[]; mark: boolean; submit: boolean;
  attendance: boolean; alerts: boolean; courses: boolean; live: boolean; interviews?: boolean;
  handovers?: Handover[]; coverRequests?: CoverRequest[];
};

type NavItem = {
  key: string;
  label: string;
  detail: string;
  icon: LucideIcon;
  url: string;
  active: boolean;
  show: boolean | undefined;
};

const HANDOVER_CATEGORIES = [
  { key: 'general', label: 'General' },
  { key: 'issue', label: 'Issue' },
  { key: 'vip', label: 'VIP' },
  { key: 'supplies', label: 'Supplies' },
  { key: 'staffing', label: 'Staffing' },
] as const;

function isExpiringSoon(iso: string | null | undefined) {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms > Date.now() && ms - Date.now() <= 2 * 60 * 60 * 1000;
}

export default function Leadership() {
  return (
    <Suspense fallback={<div className="admin-dark grid min-h-screen place-items-center text-sm text-zinc-400">Opening leadership desk…</div>}>
      <AlertProvider practice={false}>
        <Workspace />
      </AlertProvider>
    </Suspense>
  );
}

function Workspace() {
  const params = useSearchParams();
  const [desk, setDesk] = useState<Desk>();
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [teamId, chooseTeam] = useState('');
  const [handoverShiftId, setHandoverShiftId] = useState('');
  const [query, search] = useState('');
  const [captainFilter, setCaptainFilter] = useState<string>('all');
  const [handoverCategory, setHandoverCategory] = useState<string>('general');
  const [handoverNote, setHandoverNote] = useState('');
  const [coverFromLead, setCoverFromLead] = useState('');
  const [coverToLead, setCoverToLead] = useState('');
  const [coverUntil, setCoverUntil] = useState('');
  const [coverReason, setCoverReason] = useState('');
  const [loadError, setLoadError] = useState('');
  const [error, warn] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, save] = useState(false);
  const version = useRef(0);

  useEffect(() => {
    try {
      setExpanded(window.localStorage.getItem('cphia.leadership.nav') !== 'icons');
    } catch {
      setExpanded(true);
    }
  }, []);

  const view = params.get('view');
  useEffect(() => {
    setMenuOpen(false);
  }, [view]);

  function toggleExpanded() {
    setExpanded((current) => {
      const next = !current;
      try {
        window.localStorage.setItem('cphia.leadership.nav', next ? 'detail' : 'icons');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  async function signOut() {
    await fetch('/api/admin/logout', { method: 'POST' });
    window.location.replace('/admin/login');
  }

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
    return () => {
      version.current++;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [load]);

  const team = desk?.teams.find((t) => t.id === teamId) ?? desk?.teams[0];
  const handoverShift = useMemo(() => {
    if (!team) return undefined;
    if (handoverShiftId) return team.shifts.find((s) => s.id === handoverShiftId);
    return team.shifts.find((s) => s.status === 'open') ?? team.shifts[0];
  }, [team, handoverShiftId]);
  const isSupervisor = Boolean(desk?.role.includes('supervisor'));
  const roleLabel = (desk?.role || 'Leadership').replaceAll('_', ' ');

  const teamCaptains = useMemo(() => team?.captains ?? [], [team]);
  const teamContacts = useMemo(() => team?.contacts ?? [], [team]);
  const shiftHandovers = useMemo(
    () => (desk?.handovers ?? []).filter((h) => h.teamId === team?.id && (!handoverShift || h.shiftId === handoverShift.id)),
    [desk?.handovers, team?.id, handoverShift],
  );
  const pendingCoverRequests = useMemo(
    () => (desk?.coverRequests ?? []).filter((r) => r.teamId === team?.id && r.status === 'pending'),
    [desk?.coverRequests, team?.id],
  );

  // Per-captain headcount and cover status for supervisors
  const captainGroups = useMemo(() => {
    if (!team || !isSupervisor) return [];
    const groups = new Map<string, { label: string; total: number; expiring: boolean }>();
    for (const captain of desk?.captains?.[team.id] ?? []) {
      groups.set(captain.name, { label: captain.name, total: 0, expiring: false });
    }
    for (const m of team.members) {
      const key = m.captain || 'Unassigned';
      const entry = groups.get(key) ?? { label: key, total: 0, expiring: false };
      entry.total++;
      if (isExpiringSoon(m.coverUntil)) entry.expiring = true;
      groups.set(key, entry);
    }
    return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [team, isSupervisor, desk?.captains]);

  const hasNamedCaptains = captainGroups.some((g) => g.label !== 'Unassigned');

  async function submitHandover(event: React.FormEvent) {
    event.preventDefault();
    if (!team || !handoverShift || !handoverNote.trim() || saving) return;
    save(true);
    warn('');
    setNotice('');
    try {
      const res = await fetch('/api/leadership', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'handover',
          team: team.id,
          shift: handoverShift.id,
          category: handoverCategory,
          note: handoverNote.trim(),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw Error(body.message || 'Could not save handover note.');
      setHandoverNote('');
      setNotice('Handover note saved.');
      await load();
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not save handover note.');
    } finally {
      save(false);
    }
  }

  async function submitCover(event: React.FormEvent) {
    event.preventDefault();
    if (!team || !coverUntil || saving) return;
    save(true);
    warn('');
    setNotice('');
    try {
      const payload = isSupervisor
        ? {
            action: 'cover',
            team: team.id,
            fromLead: coverFromLead,
            coverLead: coverToLead,
            until: new Date(coverUntil).toISOString(),
          }
        : {
            action: 'cover_request',
            team: team.id,
            proposedLead: coverToLead || null,
            until: new Date(coverUntil).toISOString(),
            reason: coverReason.trim(),
          };
      const res = await fetch('/api/leadership', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw Error(body.message || 'Could not submit cover change.');
      setCoverReason('');
      setCoverUntil('');
      setNotice(isSupervisor ? `Temporary cover applied (${body.count ?? 0} volunteers).` : 'Cover request sent to your supervisor.');
      await load();
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not submit cover change.');
    } finally {
      save(false);
    }
  }

  async function decideCover(requestId: string, decision: 'approved' | 'declined', coverLead?: string | null) {
    if (saving) return;
    save(true);
    warn('');
    setNotice('');
    try {
      const res = await fetch('/api/leadership', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cover_decision', requestId, decision, coverLead: coverLead || undefined }),
      });
      const body = await res.json();
      if (!res.ok) throw Error(body.message || 'Could not update cover request.');
      setNotice(decision === 'approved' ? 'Cover request approved and applied.' : 'Cover request declined.');
      await load();
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not update cover request.');
    } finally {
      save(false);
    }
  }

  // Discard cached learner/incident details when the roster changes during a session.
  const scopeKey = desk?.teams.map((t) => [t.id, ...t.members.map((m) => m.id + ':' + m.captain)].join(',')).join('|');
  const liveTab = !view && params.has('tab');
  const locked = !desk ? null
    : liveTab && !desk.live && !desk.practiceRole ? desk.liveReason || 'Live tracking unavailable.'
    : view === 'alerts' && !desk.alerts ? desk.alertReason || 'Alerts unavailable.'
    : view === 'courses' && !desk.courses ? 'Ask your administrator for course access.' : null;
  const items: NavItem[] = [
    {
      key: 'team',
      label: 'My team',
      detail: 'Roster, handovers, and cover',
      icon: Users,
      url: '/leadership',
      active: !view && !params.has('tab'),
      show: true,
    },
    {
      key: 'attendance',
      label: 'Attendance',
      detail: 'Mark present, late, absent, or excused',
      icon: CalendarCheck,
      url: '/leadership?view=attendance',
      active: view === 'attendance',
      show: desk?.attendance,
    },
    {
      key: 'live',
      label: desk?.practiceRole ? 'Live tracking · Practice' : 'Live tracking',
      detail: 'Live locations and boundary checks',
      icon: MapPinned,
      url: '/leadership?tab=map',
      active: liveTab,
      show: true,
    },
    {
      key: 'alerts',
      label: 'Alerts',
      detail: 'Report incidents and coordinate',
      icon: Siren,
      url: '/leadership?view=alerts',
      active: view === 'alerts',
      show: true,
    },
    {
      key: 'courses',
      label: 'Courses',
      detail: 'Training, lessons and attendance',
      icon: GraduationCap,
      url: '/leadership?view=courses',
      active: view === 'courses',
      show: true,
    },
    {
      key: 'messages', label: 'Messages', detail: 'Team updates and read receipts',
      icon: MessageSquare, url: '/leadership?view=messages', active: view === 'messages', show: true,
    },
    {
      key: 'evaluation',
      label: 'Daily evaluation',
      detail: 'Rate your team after each shift',
      icon: Star,
      url: '/leadership?view=evaluation',
      active: view === 'evaluation',
      show: desk?.mark,
    },
    {
      key: 'interviews',
      label: 'Interviews',
      detail: 'Score applicants and write what you saw',
      icon: ClipboardCheck,
      url: '/leadership?view=interviews',
      active: view === 'interviews',
      show: desk?.interviews,
    },
  ];
  const visibleItems = items.filter((item) => item.show);

  const members = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (team?.members ?? []).filter((m) => {
      if (q && ![m.name, m.code, m.sector, m.captain].join(' ').toLowerCase().includes(q)) return false;
      if (isSupervisor && captainFilter !== 'all') {
        const capLabel = m.captain || 'Unassigned';
        if (capLabel !== captainFilter) return false;
      }
      return true;
    });
  }, [team?.members, query, isSupervisor, captainFilter]);

  const leadNameById = useMemo(
    () => new Map(teamCaptains.map((c) => [c.leadId, c.name])),
    [teamCaptains],
  );

  function NavLinks({ detailed, mobile = false }: { detailed: boolean; mobile?: boolean }) {
    return (
      <>
        {!desk
          ? Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className={cn('animate-pulse rounded-2xl bg-white/8', detailed ? 'h-14' : 'size-11')} />
            ))
          : visibleItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.url}
                  href={href(item.url)}
                  title={item.label}
                  aria-current={item.active ? 'page' : undefined}
                  onClick={() => { if (mobile) setMenuOpen(false); }}
                  className={cn(
                    'flex rounded-2xl text-sm transition',
                    detailed ? 'items-start gap-3 px-3 py-2.5' : 'size-11 items-center justify-center',
                    item.active
                      ? 'bg-white/10 text-white shadow-[inset_0_0_0_1px_rgba(231,193,90,0.45)]'
                      : 'text-zinc-300 hover:bg-white/8 hover:text-white',
                  )}
                >
                  <Icon className={cn('size-[18px] shrink-0', item.active && 'text-[#e7c15a]', detailed && 'mt-0.5')} />
                  {detailed ? (
                    <span className="min-w-0">
                      <span className="block font-medium">{item.label}</span>
                      <span className="mt-0.5 block text-[11px] leading-4 text-zinc-400">{item.detail}</span>
                    </span>
                  ) : (
                    <span className="sr-only">{item.label}</span>
                  )}
                </Link>
              );
            })}
      </>
    );
  }

  return (
    <div className="admin-dark min-h-screen text-foreground">
      {/* Desktop sidebar matching AdminShell */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-white/10 bg-black/45 backdrop-blur-2xl transition-[width] duration-200 print:hidden md:flex',
          expanded ? 'w-[280px]' : 'w-[92px]',
        )}
      >
        <div className={cn('flex items-center border-b border-white/10', expanded ? 'justify-between gap-2 px-3 py-3' : 'justify-center px-3 py-4')}>
          {expanded ? (
            <div className="min-w-0 flex-1 rounded-xl px-1 py-1 transition hover:bg-white/5">
              <BrandLogo
                tone="auto"
                href={href('/leadership')}
                priority
                className="h-11 w-auto max-w-full object-contain object-left"
                alt="Ethiopia Volunteers leadership desk"
              />
            </div>
          ) : (
            <BrandMark
              href={href('/leadership')}
              priority
              className="size-11 rounded-2xl border border-[#e7c15a]/35 bg-black/30 p-1.5 transition hover:border-[#e7c15a]/60 hover:bg-[#e7c15a]/10"
            />
          )}
          {expanded ? (
            <Button variant="ghost" size="icon" className="shrink-0 text-zinc-300" onClick={toggleExpanded} aria-label="Show icons only">
              <PanelLeftClose />
            </Button>
          ) : null}
        </div>
        {!expanded ? (
          <div className="flex justify-center pt-3">
            <Button variant="ghost" size="icon" className="text-zinc-300" onClick={toggleExpanded} aria-label="Expand sidebar details">
              <PanelLeftOpen />
            </Button>
          </div>
        ) : null}
        <nav aria-label="Leadership" className={cn('flex flex-1 flex-col gap-1 overflow-y-auto p-3', !expanded && 'items-center')}>
          <NavLinks detailed={expanded} />
        </nav>
        <div className={cn('border-t border-white/10 p-3', !expanded && 'flex flex-col items-center')}>
          {expanded ? (
            <div className="mb-2 px-1">
              <p className="truncate text-sm font-medium text-white">{desk?.name || 'Leadership'}</p>
              <p className="truncate text-xs capitalize text-zinc-400">{roleLabel}</p>
            </div>
          ) : null}
          <Button
            variant="ghost"
            className={cn('text-zinc-300 hover:bg-white/8 hover:text-white', expanded ? 'h-10 w-full justify-start gap-2' : 'size-11')}
            onClick={() => void signOut()}
          >
            <LogOut className="size-4" />
            {expanded ? 'Sign out' : <span className="sr-only">Sign out</span>}
          </Button>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {menuOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMenuOpen(false)} />
          <div className="relative flex h-full w-[280px] max-w-[85vw] flex-col border-r border-white/10 bg-[#0b0d0e] shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <BrandLogo tone="auto" href={href('/leadership')} className="h-10 w-auto object-contain object-left" alt="Ethiopia Volunteers" />
              <Button variant="ghost" size="icon" className="text-zinc-300" onClick={() => setMenuOpen(false)} aria-label="Close menu">
                <X className="size-5" />
              </Button>
            </div>
            <nav aria-label="Mobile leadership menu" className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
              <NavLinks detailed mobile />
            </nav>
            <div className="border-t border-white/10 p-3">
              <p className="truncate px-1 text-sm font-medium text-white">{desk?.name || 'Leadership'}</p>
              <p className="mb-2 truncate px-1 text-xs capitalize text-zinc-400">{roleLabel}</p>
              <Button variant="ghost" className="h-10 w-full justify-start gap-2 text-zinc-300" onClick={() => void signOut()}>
                <LogOut className="size-4" />Sign out
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main layout column */}
      <div
        className={cn(
          'flex min-h-screen flex-col transition-[padding] duration-200 print:pl-0',
          'md:pl-[var(--desk-sidebar)]',
          expanded ? 'md:[--desk-sidebar:280px]' : 'md:[--desk-sidebar:92px]',
        )}
      >
        <header className="sticky top-0 z-20 border-b border-white/10 bg-black/55 backdrop-blur-xl print:hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-3 sm:px-5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                className="inline-flex items-center gap-2 text-sm font-medium text-white md:hidden"
                onClick={() => setMenuOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="size-5" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[#e7c15a]">{roleLabel}</p>
                <p className="truncate text-sm font-medium text-white">{desk?.name || 'Leadership desk'}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <ThemeToggle />
              <InstallAppButton app="leads" detailed={false} variant="ghost" />
              {desk?.alerts && <AlertIndicator leadership inboxOpen={view === 'alerts'} />}
              <Button variant="ghost" size="sm" className="text-zinc-300 hover:text-white md:hidden" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 md:pb-12 print:pb-6">
          {desk && !(liveTab && desk.practiceRole) && <LeadDrill />}
          {desk?.live && <div className="mb-4 print:hidden"><LocationPrompt view="lead" /></div>}
          {(loadError || error) && (
            <p role="alert" className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {loadError || error}{' '}
              <button className="underline" onClick={() => { warn(''); void load(); }}>Refresh</button>
            </p>
          )}
          {notice && (
            <p role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-200 print:hidden">
              <CheckCircle2 size={16} /> {notice}
            </p>
          )}

          {!desk ? (
            !loadError && <div className="py-12 text-center text-sm text-zinc-400">Loading your assignments…</div>
          ) : locked ? (
            <section role="status" className="flex gap-3 rounded-2xl border border-white/15 p-5">
              <LockKeyhole size={20} aria-hidden />{locked}
            </section>
          ) : view === 'messages' ? (
            <MessageDesk key={scopeKey} title="Messages to me" />
          ) : view === 'attendance' && desk.attendance ? (
            <AdminAttendancePage key={scopeKey} />
          ) : view === 'alerts' && desk.alerts ? (
            <AlertCenter key={scopeKey} desk practice={false} />
          ) : view === 'courses' && desk.courses ? (
            <Courses key={scopeKey} desk />
          ) : view === 'evaluation' && desk.mark ? (
            <EvaluationPage />
          ) : view === 'interviews' && desk.interviews ? (
            <InterviewsPage />
          ) : liveTab && desk.practiceRole ? (
            <LeadPractice key={desk.adminId + ':' + desk.practiceRole} role={desk.practiceRole}
              checks={params.get('tab') === 'checks'} />
          ) : liveTab && desk.live ? (
            <TrackingDesk key={scopeKey} leadership>{null}</TrackingDesk>
          ) : !team ? (
            <section className="rounded-3xl border border-white/10 bg-black/35 p-6 backdrop-blur-xl">
              <h2 className="text-xl font-semibold text-white">No current assignments</h2>
              <p className="mt-2 text-sm text-zinc-400">Ask your administrator to assign your roster in Operational Spaces.</p>
            </section>
          ) : (
            <div className="grid gap-5">
              {isSupervisor && <SpaceEditor key={team.id} teamId={team.id} onChanged={() => void load()} />}
              <section className="rounded-3xl border border-white/10 bg-black/35 p-5 backdrop-blur-xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-white">My volunteers · {team.members.length}</h2>
                    <p className="mt-0.5 text-xs text-zinc-400">Assigned roster for {team.event} · {team.name}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 print:hidden">
                    {desk.attendance && (
                      <Link
                        href={href('/leadership?view=attendance')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e7c15a]/40 bg-[#e7c15a]/15 px-3 text-sm font-medium text-[#f6e7b2] transition hover:bg-[#e7c15a]/25"
                      >
                        <ClipboardCheck size={15} />Open attendance
                      </Link>
                    )}
                    <Button variant="outline" size="sm" className="h-9" onClick={() => window.print()}>
                      <Printer size={15} className="mr-1.5" />Print roster
                    </Button>
                    <Button variant="outline" size="sm" className="h-9" onClick={() => { warn(''); void load(); }}>
                      <RefreshCw size={14} className="mr-1.5" />Refresh
                    </Button>
                  </div>
                </div>

                <div className="my-5 grid gap-4 text-sm print:hidden">
                  <label className="grid gap-1.5 text-zinc-300">Operational space
                    <select className={controlClass} value={team.id} onChange={(e) => { chooseTeam(e.target.value); setHandoverShiftId(''); search(''); setCaptainFilter('all'); }}>
                      {desk.teams.map((t) => <option key={t.id} value={t.id}>{t.event} · {t.name}</option>)}
                    </select>
                  </label>
                </div>

                {isSupervisor && hasNamedCaptains && (
                  <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {captainGroups.map((cap) => (
                      <button
                        key={cap.label}
                        type="button"
                        onClick={() => setCaptainFilter(captainFilter === cap.label ? 'all' : cap.label)}
                        className={cn(
                          'rounded-2xl border p-3 text-left text-xs transition',
                          captainFilter === cap.label
                            ? 'border-[#e7c15a]/50 bg-[#e7c15a]/10 text-white'
                            : 'border-white/10 bg-black/25 text-zinc-200 hover:border-white/25',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                          <span className="truncate">{cap.label}</span>
                          <span>{cap.total}</span>
                        </div>
                        <p className="mt-1 text-zinc-400">
                          {cap.total} assigned{cap.expiring ? ' · Cover ending soon' : ''}
                        </p>
                      </button>
                    ))}
                  </div>
                )}

                {isSupervisor && !hasNamedCaptains && captainGroups.length > 0 && (
                  <p className="mb-4 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-zinc-300 print:hidden">
                    No zone captains are assigned to this space yet. All {team.members.length} volunteer{team.members.length === 1 ? '' : 's'} are currently unassigned.
                  </p>
                )}

                <div className={cn('grid gap-3 print:hidden', isSupervisor && hasNamedCaptains && 'md:grid-cols-[1fr_auto]')}>
                  <input
                    type="search"
                    className={controlClass}
                    aria-label="Search assigned volunteers"
                    placeholder="Search by volunteer, ID, sector or captain"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  {isSupervisor && hasNamedCaptains && (
                    <select
                      className={controlClass}
                      aria-label="Filter by zone captain"
                      value={captainFilter}
                      onChange={(e) => setCaptainFilter(e.target.value)}
                    >
                      <option value="all">All captains</option>
                      {captainGroups.map((cap) => (
                        <option key={cap.label} value={cap.label}>{cap.label} ({cap.total})</option>
                      ))}
                    </select>
                  )}
                </div>

                <ul className="mt-4 divide-y divide-white/10">
                  {members.map((m) => {
                    const expiring = isExpiringSoon(m.coverUntil);
                    return (
                      <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                        <div>
                          <p className="font-semibold text-white">{m.name}</p>
                          <p className="text-sm text-zinc-400">{m.code} · {m.sector}</p>
                          {isSupervisor && (
                            <p className="text-xs text-zinc-400">
                              Captain · {m.captain || 'Unassigned'}
                              {m.coverUntil && (
                                <span className={expiring ? ' text-amber-300' : ''}>
                                  {' '}· Cover until {new Date(m.coverUntil).toLocaleString()}
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {!members.length && <p className="py-4 text-sm text-zinc-400">No matching volunteers.</p>}
              </section>

              <div className="grid gap-5 lg:grid-cols-2 print:hidden">
                {/* Shift handover notes */}
                <section className="rounded-3xl border border-white/10 bg-black/35 p-5 backdrop-blur-xl">
                  <div className="mb-3 flex items-center gap-2">
                    <MessageSquarePlus size={18} className="text-[#e7c15a]" aria-hidden />
                    <h3 className="text-base font-semibold text-white">Shift handover notes</h3>
                  </div>
                  {team.shifts.length > 0 ? (
                    <form onSubmit={submitHandover} className="mb-4 grid gap-2.5">
                      <select
                        className={controlClass}
                        aria-label="Shift for handover note"
                        value={handoverShift?.id || ''}
                        onChange={(e) => setHandoverShiftId(e.target.value)}
                      >
                        {team.shifts.map((s) => (
                          <option key={s.id} value={s.id}>{s.date} · {s.name} · {s.start.slice(0, 5)}</option>
                        ))}
                      </select>
                      <select
                        className={controlClass}
                        aria-label="Handover category"
                        value={handoverCategory}
                        onChange={(e) => setHandoverCategory(e.target.value)}
                      >
                        {HANDOVER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                      </select>
                      <textarea
                        className={`${controlClass} min-h-20 py-2.5`}
                        placeholder="Share issues, VIP updates, supply needs, or next-shift notes…"
                        value={handoverNote}
                        maxLength={2000}
                        onChange={(e) => setHandoverNote(e.target.value)}
                      />
                      <Button type="submit" disabled={saving || !handoverNote.trim()}>Post handover note</Button>
                    </form>
                  ) : (
                    <p className="mb-3 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-zinc-400">
                      No ops shifts scheduled for this space yet. Notes appear once a shift is created in Shifts.
                    </p>
                  )}
                  <ul className="divide-y divide-white/10 text-sm">
                    {shiftHandovers.map((h) => (
                      <li key={h.id} className="py-2.5">
                        <p className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                          <span className="font-medium capitalize text-zinc-200">{h.category} · {h.authorName}</span>
                          <span>{new Date(h.createdAt).toLocaleString()}</span>
                        </p>
                        <p className="mt-1 text-zinc-200">{h.note}</p>
                      </li>
                    ))}
                    {!shiftHandovers.length && <p className="py-2 text-xs text-zinc-500">No handover notes yet.</p>}
                  </ul>
                </section>

                {/* Leadership contacts & temporary cover */}
                <section className="rounded-3xl border border-white/10 bg-black/35 p-5 backdrop-blur-xl">
                  <div className="mb-3 flex items-center gap-2">
                    <ShieldAlert size={18} className="text-[#e7c15a]" aria-hidden />
                    <h3 className="text-base font-semibold text-white">Team leads &amp; cover</h3>
                  </div>

                  {teamContacts.length > 0 && (
                    <ul className="mb-4 divide-y divide-white/10 text-sm">
                      {teamContacts.map((c) => (
                        <li key={c.adminId + c.role} className="flex items-center justify-between gap-2 py-2.5">
                          <div>
                            <p className="font-medium text-white">{c.name}</p>
                            <p className="text-xs text-zinc-400">{c.role}</p>
                          </div>
                          {c.email && (
                            <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 text-xs text-zinc-300 underline hover:text-white">
                              <Mail size={14} />{c.email}
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {isSupervisor && pendingCoverRequests.length > 0 && (
                    <div className="mb-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm">
                      <p className="mb-2 font-semibold text-amber-200">Pending cover requests ({pendingCoverRequests.length})</p>
                      <ul className="grid gap-2">
                        {pendingCoverRequests.map((req) => (
                          <li key={req.id} className="rounded-xl bg-black/35 p-2.5 text-xs">
                            <p className="font-medium text-white">
                              {leadNameById.get(req.requesterLeadId) || 'Captain'} → {req.proposedLeadId ? (leadNameById.get(req.proposedLeadId) || 'Captain') : 'Any available'}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 text-zinc-300">
                              <Clock size={12} /> Until {new Date(req.untilAt).toLocaleString()}
                            </p>
                            <p className="mt-1 text-zinc-300">{req.reason}</p>
                            <div className="mt-2 flex gap-2">
                              <Button size="sm" disabled={saving || !req.proposedLeadId} onClick={() => void decideCover(req.id, 'approved', req.proposedLeadId)}>Approve</Button>
                              <Button size="sm" variant="ghost" disabled={saving} onClick={() => void decideCover(req.id, 'declined')}>Decline</Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {teamCaptains.length >= 2 && (
                    <form onSubmit={submitCover} className="grid gap-2.5 text-sm">
                      <p className="font-medium text-zinc-200">
                        {isSupervisor ? 'Assign temporary cover' : 'Request temporary cover'}
                      </p>
                      {isSupervisor && (
                        <select className={controlClass} required value={coverFromLead} onChange={(e) => setCoverFromLead(e.target.value)}>
                          <option value="">Captain being covered</option>
                          {teamCaptains.map((c) => <option key={c.leadId} value={c.leadId}>{c.name} ({c.assignedCount})</option>)}
                        </select>
                      )}
                      <select className={controlClass} required={isSupervisor} value={coverToLead} onChange={(e) => setCoverToLead(e.target.value)}>
                        <option value="">{isSupervisor ? 'Covering captain' : 'Suggested substitute (optional)'}</option>
                        {teamCaptains
                          .filter((c) => (isSupervisor ? c.leadId !== coverFromLead : c.adminId !== desk.adminId))
                          .map((c) => <option key={c.leadId} value={c.leadId}>{c.name}</option>)}
                      </select>
                      <input
                        type="datetime-local"
                        className={controlClass}
                        required
                        aria-label="Temporary cover end time"
                        value={coverUntil}
                        onChange={(e) => setCoverUntil(e.target.value)}
                      />
                      {!isSupervisor && (
                        <input
                          type="text"
                          className={controlClass}
                          required
                          maxLength={500}
                          placeholder="Reason for cover request"
                          value={coverReason}
                          onChange={(e) => setCoverReason(e.target.value)}
                        />
                      )}
                      <Button type="submit" disabled={saving}>
                        {isSupervisor ? 'Apply temporary cover' : 'Send cover request'}
                      </Button>
                    </form>
                  )}
                </section>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile bottom dock matching AdminShell */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-3 bottom-[calc(.6rem+env(safe-area-inset-bottom))] z-30 flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-black/75 p-1.5 backdrop-blur-xl print:hidden md:hidden"
      >
        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.url}
              href={href(item.url)}
              aria-current={item.active ? 'page' : undefined}
              className={cn(
                'flex shrink-0 grow flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium transition',
                item.active
                  ? 'bg-white/10 text-white shadow-[inset_0_0_0_1px_rgba(231,193,90,0.45)]'
                  : 'text-zinc-400 hover:text-white',
              )}
            >
              <Icon className={cn('size-[18px]', item.active && 'text-[#e7c15a]')} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
