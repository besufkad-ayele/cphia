'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ClipboardList, IdCard, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { subsectorFieldForSector } from '@cphia/shared/constants';
import { ATTENDANCE_STATUSES, type AttendanceStatus } from '@/app/lib/admin/ops';
import { adminFetch } from '@/app/lib/admin/messages';
import { hasCapability, volunteerAccess } from '@/app/lib/admin/permissions';
import { matchesSearch, personSearchFields, scoreFields } from '@/app/lib/admin/search';
import { formatVolunteerName } from '@/app/lib/admin/types';
import { AttendanceDetailsDialog } from '@/components/admin/attendance-details-dialog';
import {
  AttendanceIdentityPanel,
  AttendanceIdentitySheet,
} from '@/components/admin/attendance-identity-dialog';
import { AttendanceScanDialog } from '@/components/admin/attendance-scan-dialog';
import { Banner, controlClass, PageHeader } from '@/components/admin/console';
import { PinBelowHeader } from '@/components/admin/pin-below-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { BrandLoader } from '@/components/brand/brand-loader';
import { href } from '@/lib/app-href';
import { cn } from '@/lib/utils';

const SHIFT_STORAGE_KEY = 'cphia.attendance.shiftId';
const BLOCK_STORAGE_KEY = 'cphia.attendance.blockId';
const UNGROUPED_BLOCK = '__ungrouped__';

type Shift = {
  id: string;
  name: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  location: string;
  capacity: number;
  kind?: string;
  team_id?: string | null;
  block_id?: string | null;
  sheet_status?: string;
  is_floor_default?: boolean;
  ops_cohorts: { name: string; code: string } | { name: string; code: string }[] | null;
  ops_teams?: { name: string; code: string } | { name: string; code: string }[] | null;
};
type Block = {
  id: string;
  name: string;
  kind: string;
  start_date: string;
  end_date: string;
  location: string;
  team_id?: string | null;
  is_floor_default?: boolean;
};
type Person = {
  id: string;
  registration_id: string;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  sector: string;
  health_subsectors?: string[] | null;
  role_subsectors?: string[] | null;
  email: string;
  phone?: string;
  review_status?: string;
};
type Row = {
  id: string;
  status: AttendanceStatus;
  notes: string;
  checked_in_at?: string | null;
  marked_by?: string | null;
  marked_by_name?: string | null;
  registration_id: string;
  registrations: Person | Person[] | null;
};
type Sheet = {
  seeded: number;
  sheetStatus: string;
  kind: string;
  teamName: string;
  counts: { present: number; late: number; absent: number; excused: number; total: number };
};

type SheetTab = 'waiting' | 'checked_in';
type SearchHit = { person: Person; row: Row | null };
type AdminSession = { role: string; permissions: string[] };

function one<T>(value: T | T[] | null) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

function personSubsectors(person: Person) {
  const field = subsectorFieldForSector(person.sector);
  if (field === 'health_subsectors') return person.health_subsectors ?? [];
  if (field === 'role_subsectors') return person.role_subsectors ?? [];
  return [...(person.health_subsectors ?? []), ...(person.role_subsectors ?? [])];
}

function personSectorLine(person: Person | null | undefined) {
  if (!person) return '';
  const subs = personSubsectors(person);
  return [person.sector, subs.length ? subs.join(', ') : null].filter(Boolean).join(' · ');
}

function personInlineDetail(person: Person | null | undefined) {
  if (!person) return '';
  return [person.phone, personSectorLine(person)].filter(Boolean).join(' · ');
}

function PersonRowActions({
  activeIdentity,
  onOpenIdentity,
  onOpenDetails,
}: {
  activeIdentity?: boolean;
  onOpenIdentity: () => void;
  onOpenDetails: () => void;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      <Button
        type="button"
        size="sm"
        variant={activeIdentity ? 'default' : 'outline'}
        className={cn(
          'h-8 gap-1.5 px-2.5 text-xs',
          activeIdentity && 'border-[#e7c15a]/50 bg-[#e7c15a]/20 text-[#f6e7b2] hover:bg-[#e7c15a]/25',
        )}
        onClick={(event) => {
          event.stopPropagation();
          onOpenIdentity();
        }}
        title="Verify identity"
        aria-label="Verify identity"
      >
        <IdCard className="size-3.5" />
        Person
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-8 gap-1.5 px-2.5 text-xs"
        onClick={(event) => {
          event.stopPropagation();
          onOpenDetails();
        }}
        title="Previous attendance and details"
        aria-label="Open volunteer details"
      >
        <ClipboardList className="size-3.5" />
        Details
      </Button>
    </div>
  );
}

function personMatches(person: Person, query: string) {
  return matchesSearch(query, [
    ...personSearchFields(person),
    ...personSubsectors(person),
  ]);
}

function rowMatches(row: Row, query: string) {
  const person = one(row.registrations);
  if (!person) return !query.trim();
  return personMatches(person, query);
}

function shiftLabel(shift: Shift) {
  const cohort = one(shift.ops_cohorts);
  const team = one(shift.ops_teams ?? null);
  const time = `${String(shift.start_time).slice(0, 5)}–${String(shift.end_time).slice(0, 5)}`;
  const bits = [
    shift.is_floor_default ? '★ Floor default' : null,
    shift.name,
    shift.shift_date,
    time,
    shift.kind || 'training',
    shift.sheet_status || 'open',
    team?.name,
    cohort?.code,
  ].filter(Boolean);
  return bits.join(' · ');
}

function statusRank(status?: AttendanceStatus | null) {
  if (status === 'present') return 0;
  if (status === 'late') return 1;
  if (status === 'excused') return 2;
  if (status === 'absent') return 3;
  return 4;
}

function readStoredShiftId() {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(SHIFT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writeStoredShiftId(id: string) {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.localStorage.setItem(SHIFT_STORAGE_KEY, id);
    else window.localStorage.removeItem(SHIFT_STORAGE_KEY);
  } catch {
    // ignore quota / private mode
  }
}

function readStoredBlockId() {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(BLOCK_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writeStoredBlockId(id: string) {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.localStorage.setItem(BLOCK_STORAGE_KEY, id);
    else window.localStorage.removeItem(BLOCK_STORAGE_KEY);
  } catch {
    // ignore quota / private mode
  }
}

function syncShiftInUrl(id: string, blockId?: string) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('shiftId', id);
  else url.searchParams.delete('shiftId');
  if (blockId && blockId !== UNGROUPED_BLOCK) url.searchParams.set('blockId', blockId);
  else if (blockId === UNGROUPED_BLOCK) url.searchParams.set('blockId', UNGROUPED_BLOCK);
  else url.searchParams.delete('blockId');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function pickPreferredBlockId(options: {
  blocks: Block[];
  shifts: Shift[];
  requestedId: string;
  defaultBlockId: string | null;
  shiftId: string;
}) {
  const { blocks, shifts, requestedId, defaultBlockId, shiftId } = options;
  if (requestedId === UNGROUPED_BLOCK) return UNGROUPED_BLOCK;
  if (requestedId && blocks.some((block) => block.id === requestedId)) return requestedId;

  const selectedShift = shifts.find((shift) => shift.id === shiftId);
  if (selectedShift?.block_id && blocks.some((block) => block.id === selectedShift.block_id)) {
    return selectedShift.block_id;
  }
  if (defaultBlockId && blocks.some((block) => block.id === defaultBlockId)) return defaultBlockId;
  const floor = blocks.find((block) => block.is_floor_default);
  if (floor) return floor.id;
  if (blocks[0]) return blocks[0].id;
  if (shifts.some((shift) => !shift.block_id)) return UNGROUPED_BLOCK;
  return '';
}

function isAttendanceOnlyRole(session: AdminSession | null) {
  if (!session || session.role === 'super_admin') return false;
  const canMark = hasCapability(session, 'attendance.mark');
  if (!canMark) return false;
  return !hasCapability(session, 'attendance.verify')
    && !hasCapability(session, 'attendance.reopen')
    && !hasCapability(session, 'attendance.default');
}

function pickPreferredShiftId(options: {
  shifts: Shift[];
  requestedId: string;
  defaultShiftId: string | null;
  attendanceOnly: boolean;
}) {
  const { shifts, requestedId, defaultShiftId, attendanceOnly } = options;
  if (!shifts.length) return '';

  const byId = new Map(shifts.map((shift) => [shift.id, shift]));
  const openShifts = shifts.filter((shift) => (shift.sheet_status || 'open') === 'open');
  const pool = attendanceOnly ? (openShifts.length ? openShifts : []) : shifts;

  if (requestedId && byId.has(requestedId)) {
    const requested = byId.get(requestedId)!;
    if (!attendanceOnly || (requested.sheet_status || 'open') === 'open') return requestedId;
  }

  if (defaultShiftId && pool.some((shift) => shift.id === defaultShiftId)) return defaultShiftId;

  const floorDefault = pool.find((shift) => shift.is_floor_default);
  if (floorDefault) return floorDefault.id;

  return pool[0]?.id || '';
}

function PresentBadge({ checkedInAt }: { checkedInAt?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
      Present
      {checkedInAt ? <span className="font-normal normal-case tracking-normal text-emerald-200/80">· {checkedInAt}</span> : null}
    </span>
  );
}

function LateBadge({ checkedInAt }: { checkedInAt?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300">
      Late
      {checkedInAt ? <span className="font-normal normal-case tracking-normal text-amber-200/80">· {checkedInAt}</span> : null}
    </span>
  );
}

function notePlaceholder(lastPresentAt?: string | null) {
  if (!lastPresentAt) return 'Optional note';
  const date = new Date(lastPresentAt);
  if (Number.isNaN(date.getTime())) return `Last present ${lastPresentAt}`;
  return `Last present ${date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function MarkButtons({
  currentStatus,
  savedStatus,
  pending,
  locked,
  canMark = true,
  onMark,
  compact,
}: {
  currentStatus?: AttendanceStatus | null;
  savedStatus?: AttendanceStatus | null;
  pending?: boolean;
  locked: boolean;
  canMark?: boolean;
  onMark: (status: AttendanceStatus) => void;
  compact?: boolean;
}) {
  if (!canMark) return null;
  // Lock uses the saved sheet mark so Present can only be changed to Absent after submit.
  const alreadyPresent = savedStatus === 'present';
  return (
    <div className={cn('grid gap-1', compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
      {ATTENDANCE_STATUSES.map((status) => {
        const disabled = locked || (alreadyPresent && status !== 'absent');
        const selected = currentStatus === status;
        const activeTone =
          selected
            ? status === 'late'
              ? 'border-amber-500/50 bg-amber-500/20 text-amber-100'
              : status === 'present'
                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-100'
                : pending
                  ? 'border-[#e7c15a]/60 bg-[#e7c15a]/15 text-[#f6e7b2]'
                  : undefined
            : undefined;
        return (
          <Button
            key={status}
            size="sm"
            className={cn('w-full capitalize', activeTone, pending && selected && 'ring-1 ring-[#e7c15a]/50')}
            variant={selected ? 'default' : status === 'present' ? 'default' : compact ? 'outline' : 'ghost'}
            onClick={() => onMark(status)}
            disabled={disabled}
          >
            {status}
          </Button>
        );
      })}
    </div>
  );
}

function AttendanceDesk() {
  const searchParams = useSearchParams();
  const [allShifts, setAllShifts] = useState<Shift[]>([]);
  const [allBlocks, setAllBlocks] = useState<Block[]>([]);
  const [defaultShiftId, setDefaultShiftId] = useState<string | null>(null);
  const [defaultBlockId, setDefaultBlockId] = useState<string | null>(null);
  const [blockId, setBlockId] = useState(searchParams.get('blockId') || '');
  const [shiftId, setShiftId] = useState(searchParams.get('shiftId') || '');
  const [rows, setRows] = useState<Row[]>([]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const loadSeq = useRef(0);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SheetTab>('waiting');
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | 'all'>('all');
  const [notesByPerson, setNotesByPerson] = useState<Record<string, string>>({});
  const [draftMarks, setDraftMarks] = useState<Record<string, AttendanceStatus>>({});
  const [submittingDrafts, setSubmittingDrafts] = useState(false);
  const [serverMatches, setServerMatches] = useState<Person[]>([]);
  const [lastPresentByPerson, setLastPresentByPerson] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [identityId, setIdentityId] = useState<string | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [leadAccess, setLeadAccess] = useState<{ scoped: boolean; canMark: boolean; canSubmit: boolean } | null>(null);

  const attendanceOnly = isAttendanceOnlyRole(session);
  const canMark = session
    ? hasCapability(session, 'attendance.mark') && (leadAccess?.canMark ?? true)
    : true;
  const canSeed = session ? hasCapability(session, 'attendance.mark') : false;
  const canSubmit = session
    ? hasCapability(session, 'attendance.submit') && (leadAccess?.canSubmit ?? true)
    : false;
  const canVerify = session ? hasCapability(session, 'attendance.verify') : false;
  const canReopen = session ? hasCapability(session, 'attendance.reopen') : false;
  const canSetDefault = session
    ? session.role === 'super_admin' && hasCapability(session, 'attendance.default')
    : false;
  const canReports = session ? hasCapability(session, 'attendance.reports') : false;
  const canRate = session ? hasCapability(session, 'attendance.mark') : false;
  const canViewVolunteerLink = session ? volunteerAccess(session) !== 'none' : false;
  const isSuperAdmin = session?.role === 'super_admin';
  const hasSheetActions = canSeed || canSubmit || canVerify || canReopen || canSetDefault;

  function markerLabel(row?: Row | null) {
    if (!isSuperAdmin || !row) return null;
    if (row.status === 'absent') return null;
    if (!row.marked_by_name) return null;
    return row.marked_by_name;
  }

  const shiftsInBlock = useMemo(() => {
    if (!blockId) return allShifts;
    if (blockId === UNGROUPED_BLOCK) return allShifts.filter((shift) => !shift.block_id);
    return allShifts.filter((shift) => shift.block_id === blockId);
  }, [allShifts, blockId]);

  const shifts = useMemo(() => {
    const pool = shiftsInBlock;
    if (!attendanceOnly) return pool;
    // open sheets, plus the one on screen so it stays put after its lead submits it
    const open = pool.filter((shift) => (shift.sheet_status || 'open') === 'open' || shift.id === shiftId);
    if (open.length) {
      return [...open].sort((a, b) => Number(Boolean(b.is_floor_default)) - Number(Boolean(a.is_floor_default)));
    }
    return [];
  }, [shiftsInBlock, attendanceOnly, shiftId]);

  const hasUngrouped = useMemo(
    () => allShifts.some((shift) => !shift.block_id),
    [allShifts],
  );

  async function loadShift(nextShiftId: string, nextBlockId = blockId, retried = false) {
    // switching shift starts a second load; only the newest one may fill the page
    const seq = ++loadSeq.current;
    const params = new URLSearchParams();
    if (nextShiftId) params.set('shiftId', nextShiftId);
    let payload: {
      shifts: Shift[];
      blocks: Block[];
      rows: Row[];
      matches: Person[];
      sheet: Sheet | null;
      defaultShiftId?: string | null;
      defaultBlockId?: string | null;
      lastPresentByPerson?: Record<string, string>;
      leadAccess?: { scoped: boolean; canMark: boolean; canSubmit: boolean };
    };
    try {
      payload = await adminFetch(`/api/admin/attendance?${params}`);
    } catch (err) {
      if (nextShiftId && !retried) {
        writeStoredShiftId('');
        writeStoredBlockId('');
        setShiftId('');
        setBlockId('');
        syncShiftInUrl('', '');
        return loadShift('', '', true);
      }
      throw err;
    }

    if (seq !== loadSeq.current) return;
    const nextShifts = payload.shifts ?? [];
    const nextBlocks = payload.blocks ?? [];
    setAllShifts(nextShifts);
    setAllBlocks(nextBlocks);
    setLeadAccess(payload.leadAccess ?? null);
    setDefaultShiftId(payload.defaultShiftId ?? null);
    setDefaultBlockId(payload.defaultBlockId ?? null);
    setRows((payload.rows ?? []).filter((row) => {
      const person = one(row.registrations);
      return !person?.review_status || person.review_status === 'approved';
    }));
    setSheet(payload.sheet);
    setLastPresentByPerson(payload.lastPresentByPerson ?? {});

    const markerOnly = isAttendanceOnlyRole(session);
    const requestedBlock = nextBlockId || readStoredBlockId() || searchParams.get('blockId') || '';
    const preferredBlock = pickPreferredBlockId({
      blocks: nextBlocks,
      shifts: nextShifts,
      requestedId: requestedBlock,
      defaultBlockId: payload.defaultBlockId ?? null,
      shiftId: nextShiftId || readStoredShiftId() || '',
    });
    if (preferredBlock && preferredBlock !== nextBlockId) {
      setBlockId(preferredBlock);
      writeStoredBlockId(preferredBlock);
    } else if (preferredBlock) {
      writeStoredBlockId(preferredBlock);
    }

    const blockPool = preferredBlock === UNGROUPED_BLOCK
      ? nextShifts.filter((shift) => !shift.block_id)
      : preferredBlock
        ? nextShifts.filter((shift) => shift.block_id === preferredBlock)
        : nextShifts;

    const requestedId = nextShiftId || readStoredShiftId() || searchParams.get('shiftId') || '';
    const preferred = pickPreferredShiftId({
      shifts: blockPool.length ? blockPool : nextShifts,
      requestedId,
      defaultShiftId: payload.defaultShiftId ?? null,
      attendanceOnly: markerOnly,
    });

    const requested = nextShifts.find((shift) => shift.id === nextShiftId);
    const requestedClosedForMarkers = Boolean(
      markerOnly
      && requested
      && (requested.sheet_status || 'open') !== 'open',
    );
    const requestedOutsideBlock = Boolean(
      preferredBlock
      && requested
      && (
        preferredBlock === UNGROUPED_BLOCK
          ? Boolean(requested.block_id)
          : requested.block_id !== preferredBlock
      ),
    );
    const shouldSnapToPreferred = Boolean(
      preferred
      && preferred !== nextShiftId
      && (!nextShiftId || !requested || requestedClosedForMarkers || requestedOutsideBlock),
    );

    if (shouldSnapToPreferred && preferred) {
      setShiftId(preferred);
      writeStoredShiftId(preferred);
      syncShiftInUrl(preferred, preferredBlock);
    } else if (nextShiftId) {
      writeStoredShiftId(nextShiftId);
      syncShiftInUrl(nextShiftId, preferredBlock);
    }

    return preferred;
  }

  useEffect(() => {
    fetch('/api/admin/me')
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!payload) return;
        setSession({
          role: payload.role || 'admin',
          permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
        });
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    if (bootstrapped) return;
    const urlShift = searchParams.get('shiftId') || '';
    const urlBlock = searchParams.get('blockId') || '';
    const storedShift = readStoredShiftId();
    const storedBlock = readStoredBlockId();
    setShiftId(urlShift || storedShift || '');
    setBlockId(urlBlock || storedBlock || '');
    setBootstrapped(true);
  }, [bootstrapped, searchParams]);

  useEffect(() => {
    if (!bootstrapped) return;
    loadShift(shiftId).catch((reason: Error) => setError(reason.message));
    // intentionally re-load when shiftId changes after bootstrap
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootstrapped, shiftId, session?.role]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setServerMatches([]);
      return;
    }
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams();
      params.set('q', q);
      params.set('scope', 'search');
      adminFetch<{ matches: Person[] }>(`/api/admin/attendance?${params}`)
        .then((payload) => setServerMatches(payload.matches ?? []))
        .catch(() => setServerMatches([]));
    }, 220);
    return () => window.clearTimeout(handle);
  }, [query]);

  const waitingRows = useMemo(
    () => rows.filter((row) => row.status === 'absent').filter((row) => rowMatches(row, query)),
    [rows, query],
  );
  const checkedInRows = useMemo(
    () => rows.filter((row) => row.status !== 'absent').filter((row) => rowMatches(row, query)),
    [rows, query],
  );

  const waitingCount = sheet?.counts
    ? sheet.counts.absent
    : rows.filter((row) => row.status === 'absent').length;
  const checkedInCount = sheet?.counts
    ? sheet.counts.present + sheet.counts.late + sheet.counts.excused
    : rows.filter((row) => row.status !== 'absent').length;

  const searchHits = useMemo(() => {
    const q = query.trim();
    if (!q) return [] as SearchHit[];

    const onSheetById = new Map(rows.map((row) => [row.registration_id, row]));
    const fromSheet = rows
      .filter((row) => rowMatches(row, q))
      .map((row) => ({ person: one(row.registrations)!, row }))
      .filter((item) => item.person);

    const sheetIds = new Set(fromSheet.map((item) => item.person.id));
    const seen = new Set<string>();
    const fromApproved: SearchHit[] = [];
    for (const person of serverMatches) {
      if (seen.has(person.id) || sheetIds.has(person.id)) continue;
      if (!personMatches(person, q)) continue;
      if (sheet?.kind === 'ops' && !onSheetById.has(person.id)) continue;
      seen.add(person.id);
      fromApproved.push({ person, row: onSheetById.get(person.id) ?? null });
    }

    return [...fromSheet, ...fromApproved]
      .sort((a, b) => {
        const scoreDelta =
          scoreFields(q, [...personSearchFields(b.person), ...personSubsectors(b.person)])
          - scoreFields(q, [...personSearchFields(a.person), ...personSubsectors(a.person)]);
        if (scoreDelta) return scoreDelta;
        return statusRank(a.row?.status) - statusRank(b.row?.status);
      })
      .slice(0, 24);
  }, [query, rows, serverMatches, sheet?.kind]);

  const searchHitIds = useMemo(() => new Set(searchHits.map((hit) => hit.person.id)), [searchHits]);

  const visibleRows = useMemo(() => {
    // While searching, only show the golden search block — avoid the same people reappearing below.
    if (query.trim()) return [];
    const base = tab === 'waiting' ? waitingRows : checkedInRows;
    const filtered = statusFilter === 'all' ? base : base.filter((row) => row.status === statusFilter);
    return filtered.filter((row) => {
      const person = one(row.registrations);
      return !person || !searchHitIds.has(person.id);
    });
  }, [tab, waitingRows, checkedInRows, statusFilter, query, searchHitIds]);

  const locked = sheet?.sheetStatus === 'verified'
    || (attendanceOnly && sheet?.sheetStatus === 'submitted');
  const selected = shifts.find((shift) => shift.id === shiftId) || allShifts.find((shift) => shift.id === shiftId);
  const selectedBlock = blockId === UNGROUPED_BLOCK
    ? null
    : allBlocks.find((block) => block.id === blockId) || null;
  const noOpenShiftForMarkers = attendanceOnly && shifts.length === 0;

  function clearDrafts() {
    setDraftMarks({});
  }

  function selectBlock(nextId: string) {
    setBlockId(nextId);
    writeStoredBlockId(nextId);
    const pool = nextId === UNGROUPED_BLOCK
      ? allShifts.filter((shift) => !shift.block_id)
      : nextId
        ? allShifts.filter((shift) => shift.block_id === nextId)
        : allShifts;
    const markerOnly = attendanceOnly;
    const openPool = markerOnly
      ? pool.filter((shift) => (shift.sheet_status || 'open') === 'open')
      : pool;
    const preferred = pickPreferredShiftId({
      shifts: openPool.length ? openPool : pool,
      requestedId: '',
      defaultShiftId,
      attendanceOnly: markerOnly,
    });
    setShiftId(preferred);
    writeStoredShiftId(preferred);
    syncShiftInUrl(preferred, nextId);
    setTab('waiting');
    setQuery('');
    setIdentityId(null);
    setDetailsId(null);
    setStatusFilter('all');
    setServerMatches([]);
    clearDrafts();
  }

  function selectShift(nextId: string) {
    setShiftId(nextId);
    writeStoredShiftId(nextId);
    syncShiftInUrl(nextId, blockId);
    setTab('waiting');
    setQuery('');
    setIdentityId(null);
    setDetailsId(null);
    setStatusFilter('all');
    setServerMatches([]);
    clearDrafts();
  }

  async function setDefaultBlock() {
    if (!blockId || blockId === UNGROUPED_BLOCK) return;
    try {
      await adminFetch(`/api/admin/shifts/blocks/${blockId}`, {
        method: 'POST',
        body: JSON.stringify({ action: 'set_default' }),
      });
      toast.success('Floor default bulk block set. Attendance opens this sheet group first.');
      await loadShift(shiftId, blockId);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not set the default bulk block.');
    }
  }

  function savedStatusFor(registrationId: string): AttendanceStatus | null {
    const row = rows.find((item) => item.registration_id === registrationId);
    return row?.status ?? null;
  }

  function displayStatusFor(registrationId: string, saved?: AttendanceStatus | null) {
    return draftMarks[registrationId] ?? saved ?? savedStatusFor(registrationId);
  }

  function queueMark(registrationId: string, status: AttendanceStatus) {
    if (locked) {
      toast.error(
        sheet?.sheetStatus === 'submitted'
          ? 'Sheet is submitted. An admin must reopen it before floor staff can mark again.'
          : 'Sheet is verified. Reopen it before changing marks.',
      );
      return;
    }
    const saved = savedStatusFor(registrationId);
    setDraftMarks((current) => {
      const next = { ...current };
      if (saved === status) {
        delete next[registrationId];
      } else {
        next[registrationId] = status;
      }
      return next;
    });
  }

  async function submitDraftMarks() {
    if (!shiftId || locked) return;
    const entries = Object.entries(draftMarks);
    if (!entries.length) {
      toast.error('Select at least one status before submitting.');
      return;
    }
    setSubmittingDrafts(true);
    try {
      const result = await adminFetch<{
        ok: boolean;
        count?: number;
      }>('/api/admin/attendance', {
        method: 'POST',
        body: JSON.stringify({
          shiftId,
          marks: entries.map(([registrationId, status]) => ({
            registrationId,
            status,
            notes: (notesByPerson[registrationId] || '').trim(),
          })),
        }),
      });
      toast.success(`Submitted ${result.count ?? entries.length} attendance mark${(result.count ?? entries.length) === 1 ? '' : 's'}.`);
      clearDrafts();
      setQuery('');
      setServerMatches([]);
      await loadShift(shiftId);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not submit attendance.');
    } finally {
      setSubmittingDrafts(false);
    }
  }

  const draftCount = Object.keys(draftMarks).length;

  function formatCheckIn(value?: string | null) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  async function sheetAction(action: 'submit' | 'verify' | 'reopen' | 'seed' | 'set_default') {
    if (!shiftId) return;
    try {
      await adminFetch(`/api/admin/shifts/${shiftId}/sheet`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      // show the new state at once; the reload below confirms it
      const next = action === 'submit' ? 'submitted' : action === 'verify' ? 'verified' : action === 'reopen' ? 'open' : null;
      if (next) {
        setSheet((current) => (current ? { ...current, sheetStatus: next } : current));
        setAllShifts((list) => list.map((shift) => (shift.id === shiftId ? { ...shift, sheet_status: next } : shift)));
      }
      toast.success(
        action === 'submit' ? 'Sheet submitted.'
          : action === 'verify' ? 'Sheet verified.'
            : action === 'reopen' ? 'Sheet reopened.'
              : action === 'set_default' ? 'Floor default shift set. Attendance staff will open this sheet.'
                : 'Absent rows seeded.',
      );
      await loadShift(shiftId);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update the sheet.');
    }
  }

  const counts = sheet?.counts
    ? ATTENDANCE_STATUSES.map((status) => ({ status, count: sheet.counts[status] ?? 0 }))
    : ATTENDANCE_STATUSES.map((status) => ({ status, count: rows.filter((row) => row.status === status).length }));

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          kicker="FLOOR"
          title="Attendance"
          description="Select statuses for people on this shift, then Submit attendance once. Waiting stays on absents until you submit. Reports and export use verified sheets only."
        />
        <div className="flex shrink-0 flex-wrap gap-2">
          {canRate ? (
            <Link href={href('/admin/attendance/evaluation')} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>
              Daily evaluation
            </Link>
          ) : null}
          {canReports ? (
            <Link href={href('/admin/attendance/reports')} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>
              Reports & export
            </Link>
          ) : null}
        </div>
      </div>
      <Banner message={error} />

      <div className="grid gap-2 rounded-2xl border border-[#e7c15a]/35 bg-[#e7c15a]/10 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 grid gap-3">
            <div>
              <label className="text-[11px] uppercase tracking-wide text-[#e7c15a]">
                1 · Bulk sheet
              </label>
              <select
                className={cn(controlClass, 'mt-1 h-11 w-full min-w-0 truncate border-white/15 bg-black/40 pr-8')}
                value={blockId}
                onChange={(event) => selectBlock(event.target.value)}
                disabled={allBlocks.length === 0 && !hasUngrouped}
              >
                {allBlocks.length === 0 && !hasUngrouped ? (
                  <option value="">No bulk blocks yet</option>
                ) : null}
                {allBlocks.map((block) => (
                  <option key={block.id} value={block.id}>
                    {(block.is_floor_default || block.id === defaultBlockId) ? '★ ' : ''}
                    {block.name} · {block.start_date} → {block.end_date}
                  </option>
                ))}
                {hasUngrouped ? (
                  <option value={UNGROUPED_BLOCK}>Ungrouped shifts</option>
                ) : null}
              </select>
              {selectedBlock ? (
                <p className="mt-1 text-xs text-zinc-500">
                  {selectedBlock.kind} · {selectedBlock.location || 'No location'}
                  {selectedBlock.is_floor_default || selectedBlock.id === defaultBlockId ? ' · floor default bulk' : ''}
                </p>
              ) : null}
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-wide text-[#e7c15a]">
                {attendanceOnly ? '2 · Open floor shift' : '2 · Specific shift'}
              </label>
              <select
                className={cn(controlClass, 'mt-1 h-11 w-full min-w-0 truncate border-white/15 bg-black/40 pr-8')}
                value={shiftId}
                onChange={(event) => selectShift(event.target.value)}
                disabled={shifts.length === 0}
              >
                {shifts.length === 0 ? (
                  <option value="">
                    {noOpenShiftForMarkers ? 'No open shift — wait for an admin' : 'No shifts in this bulk sheet'}
                  </option>
                ) : null}
                {shifts.map((shift) => (
                  <option key={shift.id} value={shift.id}>
                    {shiftLabel(shift)}
                  </option>
                ))}
              </select>
              {selected ? (
                <p className="mt-1 text-xs text-zinc-500">
                  sheet {sheet?.sheetStatus || selected.sheet_status || 'open'}
                  {' · '}capacity {selected.capacity || 'not set'}
                  {sheet?.seeded ? ` · seeded ${sheet.seeded}` : ''}
                  {sheet?.teamName ? ` · ${sheet.teamName}` : ''}
                  {selected.is_floor_default || selected.id === defaultShiftId ? ' · floor default shift' : ''}
                </p>
              ) : null}
              {/* the end-of-day steps, out where leads see them; the menu keeps the rarer actions */}
              {selected && canSubmit && (sheet?.sheetStatus || selected.sheet_status || 'open') === 'open' ? (
                <Button type="button" className="mt-2 h-10" onClick={() => void sheetAction('submit')}>
                  Submit sheet for review
                </Button>
              ) : null}
              {selected && canVerify && (sheet?.sheetStatus || selected.sheet_status) === 'submitted' ? (
                <Button type="button" className="mt-2 h-10" onClick={() => void sheetAction('verify')}>
                  Verify sheet
                </Button>
              ) : null}
            </div>
            {attendanceOnly && locked ? (
              <p className="mt-2 text-sm text-amber-300">
                This sheet is {sheet?.sheetStatus}. Marking is blocked until an admin reopens it.
              </p>
            ) : null}
            {noOpenShiftForMarkers ? (
              <p className="mt-2 text-sm text-amber-300">
                There is no open attendance sheet right now. A superadmin must open or set the floor default shift.
              </p>
            ) : null}
          </div>

          {selected && hasSheetActions ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Sheet settings"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'icon' }),
                  'shrink-0 border-white/15 bg-black/35 text-zinc-200 hover:bg-white/10',
                )}
              >
                <Settings2 className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48 border-white/10 bg-zinc-950 text-zinc-100">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-zinc-400">Sheet actions</DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-white/10" />
                  {canSeed ? (
                    <DropdownMenuItem
                      disabled={sheet?.sheetStatus === 'verified'}
                      onClick={() => void sheetAction('seed')}
                      className="focus:bg-white/10 focus:text-white"
                    >
                      Seed absent list
                    </DropdownMenuItem>
                  ) : null}
                  {canSubmit ? (
                    <DropdownMenuItem
                      disabled={sheet?.sheetStatus === 'verified' || sheet?.sheetStatus === 'submitted'}
                      onClick={() => void sheetAction('submit')}
                      className="focus:bg-white/10 focus:text-white"
                    >
                      Submit sheet
                    </DropdownMenuItem>
                  ) : null}
                  {canVerify ? (
                    <DropdownMenuItem
                      disabled={sheet?.sheetStatus === 'verified'}
                      onClick={() => void sheetAction('verify')}
                      className="focus:bg-white/10 focus:text-white"
                    >
                      Verify (admin)
                    </DropdownMenuItem>
                  ) : null}
                  {canReopen ? (
                    <DropdownMenuItem
                      disabled={sheet?.sheetStatus === 'open'}
                      onClick={() => void sheetAction('reopen')}
                      className="focus:bg-white/10 focus:text-white"
                    >
                      Reopen
                    </DropdownMenuItem>
                  ) : null}
                  {canSetDefault && blockId && blockId !== UNGROUPED_BLOCK ? (
                    <DropdownMenuItem
                      disabled={Boolean(selectedBlock?.is_floor_default || selectedBlock?.id === defaultBlockId)}
                      onClick={() => void setDefaultBlock()}
                      className="focus:bg-white/10 focus:text-white"
                    >
                      Set bulk as floor default
                    </DropdownMenuItem>
                  ) : null}
                  {canSetDefault ? (
                    <DropdownMenuItem
                      disabled={Boolean(selected.is_floor_default)}
                      onClick={() => void sheetAction('set_default')}
                      className="focus:bg-white/10 focus:text-white"
                    >
                      Set shift as floor default
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {counts.map((item) => (
            <div
              key={item.status}
              className={cn(
                'rounded-xl border px-2 py-2 text-center',
                item.status === 'late'
                  ? 'border-amber-500/30 bg-amber-500/10'
                  : item.status === 'present'
                    ? 'border-emerald-500/25 bg-emerald-500/10'
                    : 'border-white/10 bg-black/30',
              )}
            >
              <p className={cn(
                'text-[10px] uppercase tracking-wide',
                item.status === 'late' ? 'text-amber-300' : 'text-zinc-500',
              )}
              >
                {item.status}
              </p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-white">{item.count}</p>
            </div>
          ))}
        </div>
      </div>

      <PinBelowHeader
        pinId="attendance-toolbar"
        className="grid gap-2 rounded-2xl border border-white/10 bg-[rgba(8,8,10,0.98)] px-4 py-3 shadow-[0_12px_28px_rgba(0,0,0,0.45)] backdrop-blur-xl"
      >
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
          <input
            className={controlClass}
            value={query}
            placeholder={
              leadAccess?.scoped
                ? 'Search assigned volunteers: name · ID'
                : 'Search approved: name · ID · phone'
            }
            onChange={(event) => setQuery(event.target.value)}
            disabled={!shiftId || locked}
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 border-white/15 bg-white/5 text-white"
            disabled={!shiftId || locked || !canMark}
            onClick={() => setScanOpen(true)}
          >
            Scan ID
          </Button>
          <select
            className={cn(controlClass, 'h-11 capitalize sm:w-40')}
            value={statusFilter}
            onChange={(event) => {
              const value = event.target.value as AttendanceStatus | 'all';
              setStatusFilter(value);
              if (value === 'absent') setTab('waiting');
              else if (value !== 'all') setTab('checked_in');
            }}
            disabled={!shiftId || Boolean(query.trim())}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            {ATTENDANCE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-black/35 p-1">
          <button
            type="button"
            onClick={() => { setTab('waiting'); setStatusFilter('all'); }}
            className={`rounded-xl px-3 py-2.5 text-sm font-medium transition ${tab === 'waiting' ? 'bg-[#e7c15a]/15 text-[#e7c15a]' : 'text-zinc-300 hover:bg-white/5'}`}
          >
            Waiting · {waitingCount}
          </button>
          <button
            type="button"
            onClick={() => { setTab('checked_in'); setStatusFilter('all'); }}
            className={`rounded-xl px-3 py-2.5 text-sm font-medium transition ${tab === 'checked_in' ? 'bg-[#e7c15a]/15 text-[#e7c15a]' : 'text-zinc-300 hover:bg-white/5'}`}
          >
            Checked in · {checkedInCount}
          </button>
        </div>
      </PinBelowHeader>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
        <Card className="overflow-visible">
          <CardContent className="grid gap-4 pt-6">
            {query.trim() && searchHits.length > 0 ? (
              <div className="grid gap-2">
                <p className="text-xs uppercase tracking-wide text-[#e7c15a]">Search results</p>
                {searchHits.map(({ person, row }) => {
                  const alreadyPresent = row?.status === 'present';
                  const isLate = row?.status === 'late';
                  const checkIn = formatCheckIn(row?.checked_in_at);
                  const lastPresent = lastPresentByPerson[person.id] || row?.checked_in_at || null;
                  const markedBy = markerLabel(row);
                  const inlineDetail = personInlineDetail(person);
                  return (
                    <div
                      key={person.id}
                      className={cn(
                        'grid min-w-0 gap-2 overflow-hidden rounded-2xl border px-3 py-3',
                        alreadyPresent
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : isLate
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : identityId === person.id
                              ? 'border-[#e7c15a]/60 bg-[#e7c15a]/10'
                              : 'border-[#e7c15a]/30 bg-[#e7c15a]/5',
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm text-white">{formatVolunteerName(person)}</p>
                            {alreadyPresent ? <PresentBadge checkedInAt={checkIn} /> : null}
                            {isLate ? <LateBadge checkedInAt={checkIn} /> : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                            <span className="font-mono text-[#e7c15a]">{person.registration_id}</span>
                            {inlineDetail ? <span>· {inlineDetail}</span> : null}
                            {row && !alreadyPresent && !isLate ? <span>· {row.status}</span> : null}
                            {!row ? <span>· not on sheet yet</span> : null}
                            {row?.checked_in_at && !alreadyPresent && !isLate ? <span>· in {checkIn}</span> : null}
                          </div>
                          {markedBy ? (
                            <p className="mt-1 text-[11px] text-zinc-500">
                              Marked by <span className="text-zinc-300">{markedBy}</span>
                            </p>
                          ) : null}
                        </div>
                        <PersonRowActions
                          activeIdentity={identityId === person.id}
                          onOpenIdentity={() => setIdentityId(person.id)}
                          onOpenDetails={() => setDetailsId(person.id)}
                        />
                      </div>
                      {alreadyPresent ? (
                        <p className="text-xs text-emerald-300/90">
                          Already presented for this shift. Only Absent can change this mark.
                        </p>
                      ) : (
                        <input
                          className={controlClass}
                          value={notesByPerson[person.id] ?? row?.notes ?? ''}
                          placeholder={notePlaceholder(lastPresent)}
                          disabled={locked}
                          onChange={(event) => setNotesByPerson((current) => ({ ...current, [person.id]: event.target.value }))}
                        />
                      )}
                      <MarkButtons
                        currentStatus={displayStatusFor(person.id, row?.status)}
                        savedStatus={row?.status}
                        pending={Boolean(draftMarks[person.id])}
                        locked={locked || submittingDrafts}
                        canMark={canMark}
                        compact
                        onMark={(status) => queueMark(person.id, status)}
                      />
                      {draftMarks[person.id] ? (
                        <p className="text-[11px] text-[#e7c15a]">Selected · not submitted yet</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : query.trim() ? (
              <p className="text-sm text-zinc-400">No approved matches for that search{sheet?.kind === 'ops' ? ' on this team' : ''}.</p>
            ) : null}

            {!query.trim() ? (
              <div className="grid gap-2">
                <p className="text-xs uppercase tracking-wide text-zinc-500">
                  {tab === 'waiting' ? 'Still absent' : 'Present · late · excused'}
                </p>
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {visibleRows.map((row) => {
                    const person = one(row.registrations);
                    const selectedPerson = Boolean(person && identityId === person.id);
                    const alreadyPresent = row.status === 'present';
                    const isLate = row.status === 'late';
                    const checkIn = formatCheckIn(row.checked_in_at);
                    const lastPresent = person
                      ? lastPresentByPerson[person.id] || row.checked_in_at || null
                      : row.checked_in_at || null;
                    const markedBy = markerLabel(row);
                    const inlineDetail = personInlineDetail(person);
                    return (
                      <div
                        key={row.id}
                        className={cn(
                          'grid min-w-0 gap-2 overflow-hidden rounded-2xl border px-3 py-3',
                          alreadyPresent
                            ? 'border-emerald-500/40 bg-emerald-500/10'
                            : isLate
                              ? 'border-amber-500/40 bg-amber-500/10'
                              : selectedPerson
                                ? 'border-[#e7c15a]/50 bg-[#e7c15a]/10'
                                : 'border-white/10 bg-black/25',
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-medium text-white">{person ? formatVolunteerName(person) : 'Volunteer'}</p>
                              {alreadyPresent ? <PresentBadge checkedInAt={checkIn} /> : null}
                              {isLate ? <LateBadge checkedInAt={checkIn} /> : null}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                              {person?.registration_id ? (
                                <span className="font-mono text-[#e7c15a]">{person.registration_id}</span>
                              ) : null}
                              {inlineDetail ? <span>· {inlineDetail}</span> : null}
                              {!alreadyPresent && !isLate ? <span>· {row.status}</span> : null}
                              {row.checked_in_at && !alreadyPresent && !isLate ? <span>· in {checkIn}</span> : null}
                              {row.notes ? <span>· note: {row.notes}</span> : null}
                            </div>
                            {markedBy ? (
                              <p className="mt-1 text-[11px] text-zinc-500">
                                Marked by <span className="text-zinc-300">{markedBy}</span>
                              </p>
                            ) : null}
                          </div>
                          {person ? (
                            <PersonRowActions
                              activeIdentity={selectedPerson}
                              onOpenIdentity={() => setIdentityId(person.id)}
                              onOpenDetails={() => setDetailsId(person.id)}
                            />
                          ) : null}
                        </div>
                        {alreadyPresent ? (
                          <p className="text-xs text-emerald-300/90">
                            Already presented. Only Absent can change this mark.
                          </p>
                        ) : person ? (
                          <input
                            className={controlClass}
                            value={notesByPerson[person.id] ?? row.notes ?? ''}
                            placeholder={notePlaceholder(lastPresent)}
                            disabled={locked}
                            onChange={(event) => setNotesByPerson((current) => ({ ...current, [person.id]: event.target.value }))}
                          />
                        ) : null}
                        <MarkButtons
                          currentStatus={displayStatusFor(row.registration_id, row.status)}
                          savedStatus={row.status}
                          pending={Boolean(draftMarks[row.registration_id])}
                          locked={locked || submittingDrafts}
                          canMark={canMark}
                          onMark={(status) => queueMark(row.registration_id, status)}
                        />
                        {draftMarks[row.registration_id] ? (
                          <p className="text-[11px] text-[#e7c15a]">Selected · not submitted yet</p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                {shiftId && visibleRows.length === 0 ? (
                  <p className="text-sm text-zinc-400">
                    {tab === 'waiting' ? 'Nobody left waiting — everyone is checked in or the sheet is empty.' : 'Nobody checked in yet.'}
                  </p>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <AttendanceIdentityPanel
          volunteerId={identityId}
          onClose={() => setIdentityId(null)}
        />
      </div>

      {canMark && draftCount > 0 ? (
        <div className="sticky bottom-3 z-20 rounded-2xl border border-[#e7c15a]/40 bg-zinc-950/95 p-3 shadow-lg backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#f6e7b2]">
                {draftCount} pending mark{draftCount === 1 ? '' : 's'} on this shift
              </p>
              <p className="text-xs text-zinc-400">
                Statuses stay local until you submit. Changing bulk/shift clears the selection.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={submittingDrafts}
                onClick={clearDrafts}
              >
                Clear
              </Button>
              <Button
                type="button"
                className="h-11 min-w-36"
                disabled={submittingDrafts || locked}
                onClick={() => void submitDraftMarks()}
              >
                {submittingDrafts ? 'Submitting…' : 'Submit attendance'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <AttendanceIdentitySheet
        volunteerId={identityId}
        open={Boolean(identityId)}
        onOpenChange={(open) => {
          if (!open) setIdentityId(null);
        }}
      />

      <AttendanceDetailsDialog
        volunteerId={detailsId}
        open={Boolean(detailsId)}
        onOpenChange={(open) => {
          if (!open) setDetailsId(null);
        }}
        canEditAttendance={canMark}
        showVolunteerLink={canViewVolunteerLink}
      />

      <AttendanceScanDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        shiftId={shiftId}
        onMarked={async () => {
          await loadShift(shiftId);
        }}
      />
    </div>
  );
}

export default function AttendancePage() {
  return (
    <Suspense fallback={<BrandLoader fullscreen size="lg" label="Loading attendance" />}>
      <AttendanceDesk />
    </Suspense>
  );
}
