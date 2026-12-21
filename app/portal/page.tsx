'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Award, CalendarDays, ClipboardList, ContactRound, Languages, LogOut, PackageSearch } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { VolunteerQr } from '@/components/register/volunteer-qr';
import {
  PortalLocationConsentCard,
  usePortalLocationConsent,
} from '@/components/portal/location-consent';
import { href } from '@/lib/app-href';
import { VolunteerMessages } from '@/components/messages/messages';
import { VolunteerDrill } from '@/components/drills/drills';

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
  const location = usePortalLocationConsent(data?.profile.registrationId);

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
    location.setConsent(false);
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
          registrationId: data?.profile.registrationId,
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

  const target = Math.min(2, data.forms.requiredCount);

  return (
    <main className="volunteer-home grid grid-cols-1 gap-4 lg:grid-cols-2">
      <header className="volunteer-pass flex items-center justify-between gap-3 lg:col-span-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[.18em]">Volunteer ID</p>
          <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{name}</h1>
          <p className="mt-1 font-mono text-sm">{data.profile.registrationId}</p>
          <Button type="button" variant="ghost" className="mt-2 -ml-2 h-10" onClick={() => void logout()}>
            <LogOut aria-hidden /> Sign out
          </Button>
        </div>
        <VolunteerQr value={data.profile.registrationId} size={112} className="w-24 shrink-0 sm:w-28" />
      </header>

      {error ? <p role="alert" className="text-sm text-rose-300 lg:col-span-2">{error}</p> : null}
      {data.profile.locationRequested ? (
        <p className="lg:col-span-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          Your supervisor requested a location update. Agree below, turn location on, then check in.
        </p>
      ) : null}

      <VolunteerDrill />
      <VolunteerMessages />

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

      <ServicePoints />

      <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
        <h2 className="text-lg font-semibold text-white"><CalendarDays aria-hidden /> Deployment</h2>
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
                <li className="text-sm text-zinc-500">No team assigned yet.</li>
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
                <li className="text-sm text-zinc-500">No upcoming shifts scheduled.</li>
              ) : null}
            </ul>
          </>
        )}
      </section>
      <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white"><ClipboardList aria-hidden /> Required forms</h2>
          <Link href={href('/portal/forms')} className="portal-action">
            Open forms <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
        {data.forms.requiredCount > 0 && (
          <div className="mt-4 text-sm text-zinc-400">
            <div className="flex justify-between gap-2">
              <span>{data.forms.unlocked ? 'Forms requirement met' : 'Needed for deployment'}</span>
              <span>{Math.min(data.forms.completedCount, target)} of {target}</span>
            </div>
            <progress className="mt-2 block h-1.5 w-full" aria-label="Forms needed for deployment"
              value={Math.min(data.forms.completedCount, target)} max={target} />
          </div>
        )}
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

      <div className="grid gap-4">
        <Link href={href('/portal/translate')} className="portal-tool">
          <Languages aria-hidden />
          <div>
            <h2>Talk with a guest</h2>
            <p>Translate speech or text into their language.</p>
          </div>
          <ArrowRight size={18} aria-hidden />
        </Link>
        <Link href={href('/portal/lost-found')} className="portal-tool">
          <PackageSearch aria-hidden />
          <div>
            <h2>Lost &amp; Found</h2>
            <p>Record a found item or search reports.</p>
          </div>
          <ArrowRight size={18} aria-hidden />
        </Link>
      </div>

      <section className="lg:col-span-2 rounded-2xl border border-white/10 bg-black/25 p-5">
        <h2 className="text-lg font-semibold text-white"><ContactRound aria-hidden /> Your details</h2>
        <dl className="mt-3 grid gap-4 text-sm min-[440px]:grid-cols-2">
          <div><dt className="text-zinc-500">Email</dt><dd>{data.profile.email}</dd></div>
          <div><dt className="text-zinc-500">Phone</dt><dd>{data.profile.phone}</dd></div>
          <div><dt className="text-zinc-500">Sector</dt><dd>{data.profile.sector || '—'}</dd></div>
          <div><dt className="text-zinc-500">Profession</dt><dd>{data.profile.profession || '—'}</dd></div>
          <div className="sm:col-span-2"><dt className="text-zinc-500">Residence</dt><dd>{data.profile.residence || '—'}</dd></div>
          <div><dt className="text-zinc-500">Status</dt><dd className="capitalize">{data.profile.reviewStatus}</dd></div>
          <div><dt className="text-zinc-500">Cohort</dt><dd>{data.profile.cohort}</dd></div>
        </dl>
      </section>

    </main>
  );
}

/** Points from days on duty and daily evaluations. */
function ServicePoints() {
  const [service, setService] = useState<{ points: number; days: number; late: number; average: number | null } | null>(null);
  useEffect(() => {
    fetch('/api/portal/service')
      .then((r) => (r.ok ? r.json() : null))
      .then(setService)
      .catch(() => setService(null));
  }, []);
  if (!service) return null;
  return (
    <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
      <h2 className="text-lg font-semibold text-white"><Award aria-hidden /> Your service</h2>
      <p className="mt-2 text-3xl font-semibold text-white tabular-nums">
        {service.points} <span className="text-base font-normal text-zinc-400">points</span>
      </p>
      <p className="mt-1 text-sm text-zinc-400">
        {service.days} day{service.days === 1 ? '' : 's'} on duty
        {service.average != null ? ` · your supervisors rate you ${service.average} out of 4` : ''}
      </p>
      <p className="mt-2 text-xs text-zinc-500">10 points for each day present, 5 if late, plus up to 16 from your supervisor’s daily rating.</p>
    </section>
  );
}
