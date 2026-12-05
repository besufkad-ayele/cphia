'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import { downloadExportResponse, readExportError } from '@/app/lib/admin/download-export';
import { adminFetch } from '@/app/lib/admin/messages';
import { Banner, PageHeader } from '@/components/admin/console';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { href } from '@/lib/app-href';
import { cn } from '@/lib/utils';

type SpaceShift = {
  id: string;
  name: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  sheet_status: string;
  is_floor_default?: boolean;
};

type Space = {
  id: string;
  name: string;
  code: string;
  sector?: string;
  subsector?: string;
  status: string;
  members: number;
  supervisor: string | null;
  coSupervisor: string | null;
  leads: Array<{ id: string; role: string; name: string }>;
  sheetCounts: { open: number; submitted: number; verified: number };
  shifts: SpaceShift[];
};

type Payload = {
  cohort: {
    id: string;
    name: string;
    code: string;
    venue: string;
    status: string;
    starts_on: string | null;
    ends_on: string | null;
  };
  spaces: Space[];
  totals: {
    spaces: number;
    volunteers: number;
    assignedVolunteers: number;
    openSheets: number;
    submittedSheets: number;
    verifiedSheets: number;
  };
  scoped?: boolean;
};

function leadRoleLabel(role: string) {
  if (role === 'zone_captain') return 'Zone captain';
  if (role === 'co_zone_captain') return 'Co-zone captain';
  return role;
}

export default function CohortOpsDashboardPage() {
  const params = useParams<{ id: string }>();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  useEffect(() => {
    adminFetch<Payload>(`/api/admin/cohorts/${params.id}/ops`)
      .then(setPayload)
      .catch((reason: Error) => setError(reason.message));
  }, [params.id]);

  async function exportSpace(spaceId: string, spaceName: string) {
    setExportingId(spaceId);
    try {
      const response = await fetch(href(`/api/admin/teams/${spaceId}/export`), { credentials: 'include' });
      if (!response.ok) throw new Error(await readExportError(response));
      await downloadExportResponse(response, `${spaceName || 'space'}.xlsx`);
      toast.success('Export downloaded.');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not export.');
    } finally {
      setExportingId(null);
    }
  }

  const cohort = payload?.cohort;
  const totals = payload?.totals;

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="EVENT OPS"
        title={cohort ? `${cohort.code} ops board` : 'Event ops board'}
        description={
          cohort
            ? `${cohort.name}${cohort.venue ? ` · ${cohort.venue}` : ''} — operational spaces, leadership, and sheet status for this event.`
            : 'Operational dashboard for one event / cohort.'
        }
      >
        <Link href={href(`/admin/cohorts/${params.id}`)} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>
          Event settings
        </Link>
        <Link href={href('/admin/teams')} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>
          Manage spaces
        </Link>
        <Link href={href('/admin/attendance')} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>
          Attendance
        </Link>
      </PageHeader>
      <Banner message={error} />

      {totals ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Card><CardHeader><CardTitle className="text-3xl">{totals.spaces}</CardTitle><p className="text-sm text-zinc-400">Operational spaces</p></CardHeader></Card>
          <Card><CardHeader><CardTitle className="text-3xl">{totals.assignedVolunteers}</CardTitle><p className="text-sm text-zinc-400">Assigned volunteers</p></CardHeader></Card>
          <Card><CardHeader><CardTitle className="text-3xl">{totals.openSheets}</CardTitle><p className="text-sm text-zinc-400">Open sheets</p></CardHeader></Card>
          <Card><CardHeader><CardTitle className="text-3xl">{totals.submittedSheets}</CardTitle><p className="text-sm text-zinc-400">Submitted for review</p></CardHeader></Card>
          <Card><CardHeader><CardTitle className="text-3xl">{totals.verifiedSheets}</CardTitle><p className="text-sm text-zinc-400">Verified</p></CardHeader></Card>
        </div>
      ) : null}

      <div className="grid gap-4">
        {(payload?.spaces ?? []).map((space) => (
          <Card key={space.id}>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{space.name}</CardTitle>
                  <p className="text-xs uppercase tracking-[0.14em] text-[#e7c15a]">
                    {space.status}
                    {space.code ? ` · ${space.code}` : ''}
                    {space.sector ? ` · ${space.sector}` : ''}
                    {space.subsector ? ` · ${space.subsector}` : ''}
                    {' · '}{space.members} volunteers
                  </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={href(`/admin/teams/${space.id}`)} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-9')}>
                  Open space
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  disabled={exportingId === space.id}
                  onClick={() => void exportSpace(space.id, space.code || space.name)}
                >
                  {exportingId === space.id ? 'Exporting…' : 'Excel'}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2 text-sm text-zinc-300 sm:grid-cols-2">
                <p><span className="text-zinc-500">Supervisor · </span>{space.supervisor || 'Unassigned'}</p>
                <p><span className="text-zinc-500">Co-supervisor · </span>{space.coSupervisor || 'Unassigned'}</p>
              </div>
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.14em] text-zinc-500">Zone leads</p>
                {space.leads.length ? (
                  <div className="flex flex-wrap gap-2">
                    {space.leads.map((lead) => (
                      <span key={lead.id} className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-xs text-zinc-300">
                        {lead.name} · {leadRoleLabel(lead.role)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-zinc-500">No zone captains assigned.</p>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <p className="rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-sm">Open sheets · {space.sheetCounts.open}</p>
                <p className="rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-sm">Submitted · {space.sheetCounts.submitted}</p>
                <p className="rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-sm">Verified · {space.sheetCounts.verified}</p>
              </div>
              <div className="grid gap-2">
                {space.shifts.map((shift) => (
                  <Link
                    key={shift.id}
                    href={href(`/admin/attendance?shiftId=${shift.id}`)}
                    className="rounded-2xl border border-white/10 bg-black/25 px-3 py-3 text-sm transition hover:ring-[#e7c15a]/30"
                  >
                    <p className="font-medium text-white">{shift.name}</p>
                    <p className="text-zinc-400">
                      {shift.shift_date} · {String(shift.start_time).slice(0, 5)}–{String(shift.end_time).slice(0, 5)} · sheet {shift.sheet_status}
                      {shift.is_floor_default ? ' · floor default' : ''}
                    </p>
                  </Link>
                ))}
                {space.shifts.length === 0 ? <p className="text-sm text-zinc-500">No ops shifts on this space yet.</p> : null}
              </div>
            </CardContent>
          </Card>
        ))}
        {payload && payload.spaces.length === 0 ? (
          <p className="text-sm text-zinc-400">
            No operational spaces on this event yet.{' '}
            <Link href={href('/admin/teams')} className="text-[#e7c15a] underline-offset-2 hover:underline">Create one</Link>.
          </p>
        ) : null}
      </div>
    </div>
  );
}
