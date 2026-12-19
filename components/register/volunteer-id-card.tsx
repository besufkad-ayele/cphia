'use client';

import { MapPin, ShieldCheck, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandLogo } from '@/components/brand/brand-logo';
import type { VolunteerBadge } from '@/app/register/lib/badge';
import { VolunteerQr } from '@/components/register/volunteer-qr';
import { cn } from '@/lib/utils';

export function VolunteerIdCard({
  badge,
  photoUrl,
  title,
  className,
  onEdit,
  onDownload,
  onCopy,
  onShare,
}: {
  badge: VolunteerBadge;
  photoUrl: string | null;
  title?: string;
  className?: string;
  onEdit?: () => void;
  onDownload?: () => void;
  onCopy?: () => void;
  onShare?: () => void;
}) {
  const hasAssignment = Boolean(badge.assignedSpace || badge.cohortCode || badge.supervisorName || badge.captainName);
  const metaLine = [badge.sex, badge.age ? `${badge.age} yrs` : '', badge.profession].filter(Boolean).join(' · ');

  return (
    <article className={cn('overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm ring-1 ring-foreground/10', className)}>
      {/* Top accent stripe */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#144030] via-[#2dae5d] to-[#e7c15a]" />

      <header className="flex items-center justify-between gap-3 border-b bg-background px-4 py-3">
        <div className="grid gap-0.5">
          <BrandLogo className="h-9 w-auto max-w-[180px] object-contain object-left" />
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Official Volunteer ID</p>
        </div>
        <div className="flex items-center gap-2">
          {badge.cohortCode ? (
            <span className="rounded-full bg-emerald-600/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/20">
              {badge.cohortCode}
            </span>
          ) : null}
          {onEdit ? (
            <Button type="button" variant="outline" className="h-9" onClick={onEdit}>Edit</Button>
          ) : null}
        </div>
      </header>

      <div className="grid gap-4 p-4">
        {/* Identity hero row */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="flex shrink-0 flex-row items-center gap-3 sm:flex-col sm:items-center sm:gap-2">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={badge.name}
                className="h-32 w-24 rounded-xl border border-black/10 object-cover object-top shadow-sm sm:h-36 sm:w-[112px]"
              />
            ) : (
              <div className="grid h-32 w-24 place-items-center rounded-xl border bg-muted text-muted-foreground sm:h-36 sm:w-[112px]">
                <User className="size-7" />
              </div>
            )}
            {badge.registrationId ? (
              <div className="rounded-lg border border-black/10 bg-white p-1 shadow-xs">
                <VolunteerQr value={badge.registrationId} size={88} alt={`QR for ${badge.registrationId}`} />
              </div>
            ) : null}
          </div>

          <div className="min-w-0 flex-1 grid gap-1.5">
            {title ? (
              <p className="inline-flex w-fit items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                <ShieldCheck className="size-3.5" />
                {title}
              </p>
            ) : null}
            <h2 className="break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl">
              {badge.name || 'Volunteer'}
            </h2>
            {badge.amharicName ? (
              <p className="text-sm text-muted-foreground">{badge.amharicName}</p>
            ) : null}
            <p className="font-mono text-base font-bold tracking-wide text-primary sm:text-lg">
              {badge.registrationId || 'ID pending'}
            </p>

            {/* Sector & subsector pills */}
            {(badge.sector || badge.subsector) ? (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {badge.sector ? (
                  <span className="rounded-md bg-emerald-600/12 px-2 py-0.5 text-xs font-medium text-emerald-800">
                    {badge.sector}
                  </span>
                ) : null}
                {badge.subsector ? (
                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {badge.subsector}
                  </span>
                ) : null}
              </div>
            ) : null}

            {metaLine ? (
              <p className="mt-0.5 text-xs text-muted-foreground">{metaLine}</p>
            ) : null}

            {/* Assignment box */}
            {hasAssignment ? (
              <div className="mt-2 rounded-xl border border-emerald-600/20 bg-emerald-500/8 px-3 py-2 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-emerald-800">
                  <MapPin className="size-3.5 shrink-0" />
                  {badge.assignedSpace || 'Assignment pending'}
                </p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-muted-foreground">
                  {badge.supervisorName ? (
                    <span>Supervisor: <strong className="font-medium text-foreground">{badge.supervisorName}</strong></span>
                  ) : null}
                  {badge.captainName ? (
                    <span>Zone captain: <strong className="font-medium text-foreground">{badge.captainName}</strong></span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Structured metadata grid (no cramped narrow wrapping) */}
        <dl className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-xl border bg-muted/35 p-3 text-xs sm:grid-cols-2">
          {badge.fanNumber ? (
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">FAN</dt>
              <dd className="mt-0.5 break-all font-mono text-xs font-medium">{badge.fanNumber}</dd>
            </div>
          ) : null}
          {badge.nationality ? (
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Nationality</dt>
              <dd className="mt-0.5 font-medium">{badge.nationality}</dd>
            </div>
          ) : null}
          {badge.phone ? (
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Phone</dt>
              <dd className="mt-0.5 font-medium">{badge.phone}</dd>
            </div>
          ) : null}
          {badge.residence ? (
            <div className="sm:col-span-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Residence</dt>
              <dd className="mt-0.5 break-words font-medium">{badge.residence}</dd>
            </div>
          ) : null}
          {badge.languages ? (
            <div className="sm:col-span-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Languages</dt>
              <dd className="mt-0.5 break-words font-medium">{badge.languages}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/40 px-4 py-2.5">
        <p className="text-[11px] text-muted-foreground">Present this ID at check-in and training days.</p>
        <div className="flex flex-wrap gap-2">
          {onCopy ? <Button type="button" variant="outline" className="h-9" onClick={onCopy}>Copy ID</Button> : null}
          {onDownload ? <Button type="button" className="h-9" onClick={onDownload}>Download ID</Button> : null}
          {onShare ? <Button type="button" variant="outline" className="h-9" onClick={onShare}>Share</Button> : null}
        </div>
      </footer>
    </article>
  );
}
