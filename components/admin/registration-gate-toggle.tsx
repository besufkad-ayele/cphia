'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { adminFetch } from '@/app/lib/admin/messages';
import { canControlRegistrationGate } from '@/app/lib/admin/ops-audit-access';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type CohortGate = {
  id: string;
  code: string;
  name: string;
  registrationOpen: boolean;
};

type GateState = {
  open: boolean;
  source: 'desk' | 'env';
  envLocked: boolean;
  cohorts: CohortGate[];
};

export function RegistrationGateToggle({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const [state, setState] = useState<GateState | null>(null);
  const [selectedCohortId, setSelectedCohortId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);

  async function loadGate() {
    setError(null);
    try {
      const response = await fetch('/api/admin/settings/registration');
      const payload = await response.json().catch(() => ({}));
      if (response.status === 403) {
        setAllowed(false);
        setState(null);
        return;
      }
      if (!response.ok) {
        throw new Error(
          typeof payload?.message === 'string'
            ? payload.message
            : 'Could not load registration gate.',
        );
      }
      const cohorts = Array.isArray(payload.cohorts) ? (payload.cohorts as CohortGate[]) : [];
      setAllowed(true);
      setState({
        open: Boolean(payload.open),
        source: payload.source === 'env' ? 'env' : 'desk',
        envLocked: Boolean(payload.envLocked),
        cohorts,
      });
      setSelectedCohortId((current) => {
        if (current && cohorts.some((c) => c.id === current)) return current;
        const openOne = cohorts.find((c) => c.registrationOpen);
        return openOne?.id || cohorts[0]?.id || '';
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load registration gate.');
      setState(null);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const me = await fetch('/api/admin/me').then((response) => (response.ok ? response.json() : null));
        if (cancelled) return;
        if (!canControlRegistrationGate(me)) {
          setAllowed(false);
          return;
        }
        setAllowed(true);
        await loadGate();
      } catch {
        if (!cancelled) setAllowed(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = state?.cohorts.find((c) => c.id === selectedCohortId);
  const selectedOpen = selected ? selected.registrationOpen : Boolean(state?.open);

  async function toggle() {
    if (!state || state.envLocked || busy) return;
    const next = !selectedOpen;
    setBusy(true);
    try {
      const payload = await adminFetch<{
        open?: boolean;
        source?: string;
        envLocked?: boolean;
        cohortId?: string;
      }>('/api/admin/settings/registration', {
        method: 'PATCH',
        body: JSON.stringify({
          open: next,
          cohortId: selectedCohortId || undefined,
        }),
      });
      toast.success(
        next
          ? `Registration open${selected ? ` for ${selected.code}` : ''}`
          : `Registration closed${selected ? ` for ${selected.code}` : ''}`,
      );
      await loadGate();
      if (payload.cohortId) setSelectedCohortId(payload.cohortId);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update registration.');
      await loadGate();
    } finally {
      setBusy(false);
    }
  }

  if (allowed !== true) return null;

  if (error && !state) {
    return (
      <p className={cn('text-xs text-amber-300/90', className)}>
        Registration toggle unavailable. {error.includes('MIGRATION') ? 'Apply migration 026.' : error}
      </p>
    );
  }

  if (!state) {
    return (
      <div className={cn('h-11 w-40 animate-pulse rounded-xl bg-white/10', className)} aria-hidden />
    );
  }

  const label = selectedOpen ? 'Registration open' : 'Registration closed';

  return (
    <div className={cn('flex flex-col items-stretch gap-1 sm:items-end', className)}>
      {state.cohorts.length > 0 ? (
        <select
          className="h-9 rounded-md border border-white/15 bg-black/20 px-2 text-xs text-zinc-100"
          value={selectedCohortId}
          onChange={(event) => setSelectedCohortId(event.target.value)}
          disabled={busy || state.envLocked}
        >
          {state.cohorts.map((cohort) => (
            <option key={cohort.id} value={cohort.id}>
              {cohort.code} · {cohort.registrationOpen ? 'open' : 'closed'}
            </option>
          ))}
        </select>
      ) : null}
      <Button
        type="button"
        variant={selectedOpen ? 'default' : 'outline'}
        disabled={busy || state.envLocked || (!selectedCohortId && state.cohorts.length > 0)}
        onClick={() => void toggle()}
        className={cn(
          'h-11 min-w-[11rem]',
          selectedOpen
            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
            : 'border-rose-400/40 text-rose-100 hover:bg-rose-500/10',
        )}
        title={
          state.envLocked
            ? 'Locked by NEXT_PUBLIC_REGISTRATION_OPEN on the server'
            : 'Toggle public /register for the selected cohort'
        }
      >
        {busy ? 'Saving…' : compact ? (selectedOpen ? 'Open' : 'Closed') : label}
      </Button>
      <p className="text-[11px] text-zinc-500">
        {state.envLocked
          ? 'Locked by server env — clear NEXT_PUBLIC_REGISTRATION_OPEN to use this button.'
          : selectedOpen
            ? `Volunteers can submit on /register${selected ? ` (${selected.code})` : ''}`
            : 'Public form shows closed for this cohort — tap to reopen'}
      </p>
    </div>
  );
}
