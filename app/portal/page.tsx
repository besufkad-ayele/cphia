'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { VolunteerQr } from '@/components/register/volunteer-qr';
import {
  PortalLocationConsentCard,
  usePortalLocationConsent,
} from '@/components/portal/location-consent';
import { href } from '@/lib/app-href';

type PortalMe = {
  profile: {
    registrationId: string;
    firstName: string;
    middleName?: string | null;
    lastName: string;
    email: string;
    phone: string;
    sector: string;
    profession: string;
    residence: string;
    reviewStatus: string;
    cohort: string;
    roleSubsectors?: string[];
    healthSubsectors?: string[];
    locationRequested?: boolean;
  };
  forms: {
    forms: Array<{ id: string; title: string; completed: boolean }>;
    completedCount: number;
    requiredCount: number;
    unlocked: boolean;
  };
  deployment: {
    teams: Array<{
      name: string;
      code: string;
      sector: string;
      subsector: string;
      assignmentRole: string;
    }>;
    shifts: Array<{
      id: string;
      name: string;
      shift_date: string;
      start_time: string;
      end_time: string;
      location: string;
      team_id: string | null;
    }>;
  };
};

export default function PortalHomePage() {
  const router = useRouter();
  const [data, setData] = useState<PortalMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyCheckIn, setBusyCheckIn] = useState<string | null>(null);
  const location = usePortalLocationConsent();

  async function load() {
    const response = await fetch('/api/portal/me');
    if (response.status === 401) {
      router.replace(href('/portal/login'));
      return;
    }
    if (!response.ok) {
      setError('Could not load your portal.');
      return;
    }
    setData(await response.json());
  }

  useEffect(() => {
    void load();
    // Load once on mount — do not depend on `router` (identity can churn and re-fetch forever).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function logout() {
    await fetch('/api/portal/logout', { method: 'POST' });
    router.replace(href('/portal/login'));
  }

  async function checkIn(shiftId: string) {
    setBusyCheckIn(shiftId);
    setError(null);
    try {
      if (!location.agreed) {
        throw new Error('Agree to share your location before checking in.');
      }
      const position = await location.requestLocation();
      if (!position) {
        throw new Error('Turn on location to check in. Agree above and allow location access.');
      }
      const response = await fetch('/api/portal/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shiftId,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          captured: Math.floor(position.timestamp),
          consent: location.agreed,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || 'Check-in failed.');
      }
      window.dispatchEvent(new Event('tracking:check-in'));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Check-in failed.');
    } finally {
      setBusyCheckIn(null);
    }
  }

  if (!data) {
    return <p className="text-sm text-zinc-400">{error || 'Loading portal…'}</p>;
  }

  const name = [data.profile.firstName, data.profile.middleName, data.profile.lastName]
    .filter(Boolean)
    .join(' ');

  return (
    <main className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-zinc-500">Volunteer portal</p>
          <h1 className="font-display text-3xl text-white">{name}</h1>
          <p className="mt-1 font-mono text-sm text-amber-200">{data.profile.registrationId}</p>
        </div>
        <div className="flex items-center gap-3">
          <VolunteerQr value={data.profile.registrationId} size={96} />
          <Button type="button" variant="outline" className="h-10" onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </header>

      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      {data.profile.locationRequested ? (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          Your supervisor requested a location update. Agree below, turn location on, then check in.
        </p>
      ) : null}

      <PortalLocationConsentCard
        agreed={location.agreed}
        permission={location.permission}
        error={location.error}
        checking={location.checking}
        ready={location.ready}
        onConsentChange={location.setConsent}
        onEnableLocation={() => {
          void location.requestLocation();
        }}
      />

      <section className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 p-5">
        <div>
          <h2 className="text-lg font-semibold text-white">Talk with a guest</h2>
          <p className="mt-1 text-sm text-zinc-400">Type or speak, and they read it in their language.</p>
        </div>
        <Link href={href('/portal/translate')} className="text-sm text-amber-200 underline">
          Open translator
        </Link>
      </section>

      <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
        <h2 className="text-lg font-semibold text-white">Your details</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-zinc-500">Email</dt><dd>{data.profile.email}</dd></div>
          <div><dt className="text-zinc-500">Phone</dt><dd>{data.profile.phone}</dd></div>
          <div><dt className="text-zinc-500">Sector</dt><dd>{data.profile.sector || '—'}</dd></div>
          <div><dt className="text-zinc-500">Profession</dt><dd>{data.profile.profession || '—'}</dd></div>
          <div className="sm:col-span-2"><dt className="text-zinc-500">Residence</dt><dd>{data.profile.residence || '—'}</dd></div>
          <div><dt className="text-zinc-500">Status</dt><dd className="capitalize">{data.profile.reviewStatus}</dd></div>
          <div><dt className="text-zinc-500">Cohort</dt><dd>{data.profile.cohort}</dd></div>
        </dl>
      </section>

      <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">Required forms</h2>
          <Link href={href('/portal/forms')} className="text-sm text-amber-200 underline">
            Open forms
          </Link>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Complete at least two linked forms to unlock deployment and check-in
          ({data.forms.completedCount}/{Math.max(data.forms.requiredCount, 2)}).
        </p>
        <ul className="mt-3 grid gap-2">
          {data.forms.forms.map((form) => (
            <li key={form.id} className="flex items-center justify-between rounded-lg border border-white/10 px-3 py-2 text-sm">
              <span>{form.title}</span>
              <span className={form.completed ? 'text-emerald-300' : 'text-amber-200'}>
                {form.completed ? 'Done' : 'Needed'}
              </span>
            </li>
          ))}
          {!data.forms.forms.length ? (
            <li className="text-sm text-zinc-500">No portal forms required for this cohort yet.</li>
          ) : null}
        </ul>
      </section>

      <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Lost &amp; Found</h2>
            <p className="mt-1 text-sm text-zinc-400">Record found items and search reports while helping participants.</p>
          </div>
          <Link href={href('/portal/lost-found')} className="text-sm text-amber-200 underline">
            Open Lost &amp; Found
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
        <h2 className="text-lg font-semibold text-white">Deployment</h2>
        {!data.forms.unlocked ? (
          <p className="mt-2 text-sm text-zinc-400">Finish the required forms to see your placement and shifts.</p>
        ) : (
          <>
            <ul className="mt-3 grid gap-2">
              {data.deployment.teams.map((team) => (
                <li key={`${team.code}-${team.name}`} className="rounded-lg border border-white/10 px-3 py-2 text-sm">
                  <p className="font-medium text-white">{team.name}</p>
                  <p className="text-zinc-400">
                    {[team.sector, team.subsector, team.assignmentRole].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
              {!data.deployment.teams.length ? (
                <li className="text-sm text-zinc-500">Not assigned to an operational space yet.</li>
              ) : null}
            </ul>
            <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-zinc-500">Upcoming shifts</h3>
            <ul className="mt-2 grid gap-2">
              {data.deployment.shifts.map((shift) => (
                <li key={shift.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm">
                  <div>
                    <p className="font-medium text-white">{shift.name}</p>
                    <p className="text-zinc-400">
                      {shift.shift_date} · {String(shift.start_time).slice(0, 5)}–{String(shift.end_time).slice(0, 5)}
                      {shift.location ? ` · ${shift.location}` : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    className="h-10"
                    disabled={!location.ready || busyCheckIn === shift.id}
                    onClick={() => void checkIn(shift.id)}
                  >
                    {busyCheckIn === shift.id
                      ? 'Checking in…'
                      : !location.ready
                        ? 'Enable location first'
                        : 'Check in'}
                  </Button>
                </li>
              ))}
              {!data.deployment.shifts.length ? (
                <li className="text-sm text-zinc-500">No upcoming shifts on your spaces.</li>
              ) : null}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
