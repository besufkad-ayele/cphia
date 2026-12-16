'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { adminFetch } from '@/app/lib/admin/messages';
import { LOST_FOUND_CATEGORY_LABELS } from '@/app/lib/lost-found/shared';
import { LostFoundReportForm } from '@/components/lost-found/report-form';
import { Banner, PageHeader } from '@/components/admin/console';

type Cohort = { id: string; name: string; code: string };
type HandoverDraft = {
  participantBadgeId: string;
  participantName: string;
  handoverNote: string;
  badgeVerified: boolean;
};
type Report = {
  id: string;
  reference_code: string;
  report_type: 'lost' | 'found';
  item_category: keyof typeof LOST_FOUND_CATEGORY_LABELS;
  description: string;
  location: string;
  occurred_on: string;
  status: string;
  reporter_name: string;
  participant_name: string | null;
  photoUrl: string | null;
  handover: {
    participantBadgeId: string;
    participantName: string | null;
    returnedBy: string | null;
    returnedByName: string | null;
    returnedAt: string;
    handoverNote: string;
  } | null;
  cohort: Cohort | null;
};
type PageData = {
  canReport: boolean;
  canView: boolean;
  canManage: boolean;
  reports: Report[];
  cohorts: Cohort[];
};

const REPORT_STATUSES = ['open', 'under_review', 'matched', 'closed'];

function statusLabel(status: string) {
  return status.replace(/_/g, ' ');
}

export default function LostFoundAdminPage() {
  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handoverDrafts, setHandoverDrafts] = useState<Record<string, HandoverDraft>>({});

  function updateHandoverDraft(reportId: string, changes: Partial<HandoverDraft>) {
    setHandoverDrafts((current) => ({
      ...current,
      [reportId]: {
        ...(current[reportId] ?? {
          participantBadgeId: '',
          participantName: '',
          handoverNote: '',
          badgeVerified: false,
        }),
        ...changes,
      },
    }));
  }

  async function load() {
    const next = await adminFetch<PageData>('/api/admin/lost-found');
    setData(next);
    setError(null);
  }

  useEffect(() => {
    load().catch((reason: Error) => setError(reason.message));
  }, []);

  async function updateStatus(reportId: string, status: string) {
    try {
      await adminFetch(`/api/admin/lost-found/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success('Report status updated.');
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update report.');
    }
  }

  async function completeHandover(report: Report) {
    const draft = handoverDrafts[report.id];
    if (!draft) return;
    try {
      await adminFetch(`/api/admin/lost-found/reports/${report.id}/handover`, {
        method: 'POST',
        body: JSON.stringify(draft),
      });
      toast.success(`${report.reference_code} recorded as returned.`);
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not record item handover.');
    }
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="EVENT OPERATIONS"
        title="Lost &amp; Found"
        description="Review volunteer-submitted found and participant lost-item reports, help identify matches, and track returns for your assigned team."
      />
      <Banner message={error} />

      {data?.canReport ? (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold text-white">Submit a report</h2>
          {data.cohorts.length ? (
            <LostFoundReportForm
              endpoint="/api/admin/lost-found"
              uploadIntentUrl="/api/admin/lost-found/upload-intent"
              cohorts={data.cohorts}
              onSaved={load}
            />
          ) : (
            <p className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-4 text-sm text-zinc-300">
              No active event has a Lost &amp; Found team configured yet. Ask an admin to mark a team as the dedicated Lost &amp; Found team.
            </p>
          )}
        </section>
      ) : null}

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold text-white">{data?.canView ? 'Assigned reports' : 'Your reports'}</h2>
        {data?.reports.map((report) => (
          <article key={report.id} className="grid gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 md:grid-cols-[minmax(0,1.2fr)_minmax(280px,1fr)]">
            {report.photoUrl ? (
              <img src={report.photoUrl} alt={`Photo of ${LOST_FOUND_CATEGORY_LABELS[report.item_category] || 'reported item'}`} className="h-64 w-full rounded-xl bg-black/40 object-contain md:h-80" />
            ) : (
              <div className="grid h-48 place-items-center rounded-xl bg-zinc-900 text-sm text-zinc-500">No item photo</div>
            )}
            <div className="grid content-start gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-white">
                      {report.report_type === 'lost' ? 'Lost' : 'Found'} · {LOST_FOUND_CATEGORY_LABELS[report.item_category] || 'Item'}
                    </h3>
                    <span className="rounded-full bg-white/10 px-2 py-1 text-xs capitalize text-amber-200">{statusLabel(report.status)}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold tracking-wide text-amber-200">Item ID · {report.reference_code}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {report.cohort ? `${report.cohort.code} · ${report.cohort.name} · ` : ''}{report.reporter_name} · {report.occurred_on}
                  </p>
                </div>
                {data?.canManage ? (
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Status
                    <select
                      className="h-10 rounded-lg border border-white/10 bg-zinc-950 px-3 text-sm capitalize text-white"
                      value={report.status}
                      disabled={report.status === 'returned'}
                      onChange={(event) => void updateStatus(report.id, event.target.value)}
                    >
                      {REPORT_STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                      {report.status === 'returned' ? <option value="returned">Returned (locked)</option> : null}
                    </select>
                  </label>
                ) : null}
              </div>
              {report.participant_name ? <p className="text-sm text-zinc-300">Participant: {report.participant_name}</p> : null}
              <p className="text-sm text-zinc-300">{report.description}</p>
              <p className="text-sm text-zinc-400">Location: {report.location}</p>

              {report.handover ? (
                <div className="grid gap-1 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3 text-sm text-emerald-100">
                  <p className="font-semibold">Returned to {report.handover.participantName || 'participant'}</p>
                  <p>Badge / participant ID: <strong>{report.handover.participantBadgeId}</strong></p>
                  <p>
                    {report.handover.returnedAt ? new Date(report.handover.returnedAt).toLocaleString() : ''}
                    {report.handover.returnedByName ? ` · handed over by ${report.handover.returnedByName}` : ''}
                  </p>
                  {report.handover.handoverNote ? <p>Note: {report.handover.handoverNote}</p> : null}
                </div>
              ) : null}

              {data?.canManage && report.report_type === 'found' && !['returned', 'closed'].includes(report.status) ? (
                <section className="grid gap-3 rounded-xl border border-white/10 bg-zinc-950/60 p-3">
                  <div>
                    <h4 className="font-medium text-white">Record handover</h4>
                    <p className="text-xs text-zinc-400">Check the participant badge before recording. This entry is permanent.</p>
                  </div>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Participant badge / ID
                    <input
                      className="h-10 rounded-lg border border-white/10 bg-zinc-950 px-3 text-sm text-white"
                      value={handoverDrafts[report.id]?.participantBadgeId || ''}
                      onChange={(event) => updateHandoverDraft(report.id, { participantBadgeId: event.target.value })}
                      minLength={2}
                      maxLength={80}
                      required
                    />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Participant name (optional)
                    <input
                      className="h-10 rounded-lg border border-white/10 bg-zinc-950 px-3 text-sm text-white"
                      value={handoverDrafts[report.id]?.participantName || ''}
                      onChange={(event) => updateHandoverDraft(report.id, { participantName: event.target.value })}
                      maxLength={160}
                    />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Handover note (optional)
                    <textarea
                      className="min-h-16 rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                      value={handoverDrafts[report.id]?.handoverNote || ''}
                      onChange={(event) => updateHandoverDraft(report.id, { handoverNote: event.target.value })}
                      maxLength={1000}
                    />
                  </label>
                  <label className="flex items-start gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={handoverDrafts[report.id]?.badgeVerified || false}
                      onChange={(event) => updateHandoverDraft(report.id, { badgeVerified: event.target.checked })}
                      required
                    />
                    I checked the participant’s badge / ID before releasing this item.
                  </label>
                  <button
                    type="button"
                    className="h-10 w-fit rounded-lg bg-emerald-300 px-4 text-sm font-semibold text-zinc-950 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!handoverDrafts[report.id]?.participantBadgeId.trim() || !handoverDrafts[report.id]?.badgeVerified}
                    onClick={() => void completeHandover(report)}
                  >
                    Confirm handover
                  </button>
                </section>
              ) : null}
            </div>
          </article>
        ))}
        {data && !data.reports.length ? (
          <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-zinc-400">
            {data.canView ? 'No reports have been filed for your assigned Lost & Found team.' : 'You have not submitted any reports yet.'}
          </p>
        ) : null}
      </section>
    </div>
  );
}
