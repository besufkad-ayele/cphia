'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatVolunteerName } from '@/app/lib/admin/types';
import { VolunteerAttendanceHistory } from '@/components/admin/volunteer-attendance-history';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { href } from '@/lib/app-href';
import { cn } from '@/lib/utils';

type LanguageRow = {
  language?: string | null;
  proficiency?: string | null;
};

type Detail = {
  id: string;
  registration_id?: string;
  first_name?: string;
  middle_name?: string;
  last_name?: string;
  phone?: string;
  secondary_phone?: string;
  email?: string;
  sector?: string;
  health_subsectors?: string[] | null;
  role_subsectors?: string[] | null;
  profession?: string;
  residence_region?: string;
  residence_detail?: string;
  registration_languages?: LanguageRow[] | null;
};

function useIsLargeScreen() {
  const [isLarge, setIsLarge] = useState<boolean | null>(null);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsLarge(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  return isLarge;
}

function useVolunteerDetail(volunteerId: string | null, active: boolean) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active || !volunteerId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    fetch(`/api/admin/registrations/${volunteerId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load volunteer details.');
        return response.json();
      })
      .then((payload) => {
        if (!cancelled) setDetail(payload as Detail);
      })
      .catch((reason: Error) => {
        if (!cancelled) setError(reason.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, volunteerId]);

  return { detail, loading, error };
}

function languagesLabel(rows: LanguageRow[] | null | undefined) {
  if (!rows?.length) return '';
  return rows
    .map((row) => {
      const language = (row.language || '').trim();
      if (!language) return '';
      const proficiency = (row.proficiency || '').trim();
      return proficiency ? `${language} (${proficiency})` : language;
    })
    .filter(Boolean)
    .join(', ');
}

function DetailBody({
  volunteerId,
  detail,
  loading,
  error,
  canEditAttendance,
  showVolunteerLink,
}: {
  volunteerId: string;
  detail: Detail | null;
  loading: boolean;
  error: string | null;
  canEditAttendance?: boolean;
  showVolunteerLink?: boolean;
}) {
  if (loading) {
    return (
      <div className="grid gap-3">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  const name = detail
    ? formatVolunteerName({
        firstName: detail.first_name,
        middleName: detail.middle_name,
        lastName: detail.last_name,
      }) || 'Volunteer'
    : 'Volunteer';
  const subsectors = [
    ...(detail?.health_subsectors ?? []),
    ...(detail?.role_subsectors ?? []),
  ];
  const residence = [detail?.residence_region, detail?.residence_detail].filter(Boolean).join(' / ');
  const languages = languagesLabel(detail?.registration_languages);

  return (
    <div className="grid gap-4">
      <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-medium text-white">{name}</p>
            {detail?.registration_id ? (
              <p className="mt-0.5 font-mono text-xs text-[#e7c15a]">{detail.registration_id}</p>
            ) : null}
          </div>
          {showVolunteerLink ? (
            <Link
              href={href(`/admin/volunteers/${volunteerId}`)}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}
            >
              Open full record
            </Link>
          ) : null}
        </div>

        <dl className="mt-3 grid gap-1.5 text-zinc-300 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Phone</dt>
            <dd>{detail?.phone || '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Email</dt>
            <dd className="break-all">{detail?.email || '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Sector</dt>
            <dd>
              {[detail?.sector, subsectors.length ? subsectors.join(', ') : null]
                .filter(Boolean)
                .join(' · ') || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Profession</dt>
            <dd>{detail?.profession || '—'}</dd>
          </div>
          {residence ? (
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Residence</dt>
              <dd>{residence}</dd>
            </div>
          ) : null}
          {languages ? (
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Languages</dt>
              <dd>{languages}</dd>
            </div>
          ) : null}
          {detail?.secondary_phone ? (
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Alt phone</dt>
              <dd>{detail.secondary_phone}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <VolunteerAttendanceHistory
        volunteerId={volunteerId}
        canEdit={Boolean(canEditAttendance)}
      />
    </div>
  );
}

/**
 * Details popup for attendance rows: contact/sector summary + previous attendance.
 * Large screens → centered dialog; phones → bottom sheet.
 */
export function AttendanceDetailsDialog({
  volunteerId,
  open,
  onOpenChange,
  canEditAttendance = false,
  showVolunteerLink = false,
}: {
  volunteerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canEditAttendance?: boolean;
  showVolunteerLink?: boolean;
}) {
  const isLarge = useIsLargeScreen();
  const dialogOpen = open && isLarge === true;
  const sheetOpen = open && isLarge === false;
  const active = dialogOpen || sheetOpen;
  const { detail, loading, error } = useVolunteerDetail(volunteerId, active);

  const body = volunteerId ? (
    <DetailBody
      volunteerId={volunteerId}
      detail={detail}
      loading={loading}
      error={error}
      canEditAttendance={canEditAttendance}
      showVolunteerLink={showVolunteerLink}
    />
  ) : null;

  return (
    <>
      <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto border-white/10 bg-zinc-950 p-0 text-zinc-100 sm:max-w-3xl">
          <div className="sticky top-0 z-10 border-b border-white/10 bg-zinc-950/95 px-4 py-3 backdrop-blur">
            <DialogHeader className="gap-1 p-0 text-left">
              <DialogTitle className="text-white">Volunteer details</DialogTitle>
              <DialogDescription className="text-zinc-400">
                Contact info and previous attendance across bulk sheets.
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="grid gap-3 p-4">{body}</div>
          <DialogFooter className="border-t border-white/10 p-4 sm:justify-stretch">
            <Button variant="outline" className="w-full" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={sheetOpen} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="max-h-[92vh] gap-0 overflow-y-auto rounded-t-2xl border-white/10 bg-zinc-950 p-0 pb-[calc(1rem+env(safe-area-inset-bottom))] text-zinc-100"
        >
          <div className="sticky top-0 z-10 border-b border-white/10 bg-zinc-950/95 px-4 pb-3 pt-3 backdrop-blur">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" aria-hidden />
            <SheetHeader className="p-0 text-left">
              <SheetTitle className="text-white">Volunteer details</SheetTitle>
              <SheetDescription className="text-zinc-400">
                Contact info and previous attendance across bulk sheets.
              </SheetDescription>
            </SheetHeader>
          </div>
          <div className="grid gap-3 p-4">{body}</div>
          <SheetFooter className="border-t border-white/10 p-4">
            <Button variant="outline" className="w-full" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
