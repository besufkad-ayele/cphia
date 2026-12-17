'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, MapPinOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const CONSENT_KEY = 'cphia.portal.locationConsent';

export type LocationReady = {
  agreed: boolean;
  permission: PermissionState | 'unsupported' | 'unknown';
  position: GeolocationPosition | null;
  error: string | null;
};

function geolocationErrorMessage(error: GeolocationPositionError | Error) {
  if ('code' in error) {
    if (error.code === error.PERMISSION_DENIED) {
      return 'Location permission is blocked. Turn it on for this site in your browser settings.';
    }
    if (error.code === error.POSITION_UNAVAILABLE) {
      return 'Location is unavailable. Turn on Location Services / GPS and try again.';
    }
    if (error.code === error.TIMEOUT) {
      return 'Location timed out. Keep location on and try again.';
    }
  }
  return error.message || 'Could not read your location.';
}

export function usePortalLocationConsent(identity?: string) {
  const generation = useRef(0);
  const [agreed, setAgreed] = useState(false);
  const [permission, setPermission] = useState<LocationReady['permission']>('unknown');
  const [position, setPosition] = useState<GeolocationPosition | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setAgreed(false);
    setPosition(null);
    setChecking(false);
    try {
      window.localStorage.removeItem(CONSENT_KEY);
    } catch {
      // Consent is in memory only.
    }
    return () => { generation.current++; };
  }, [identity]);

  const refreshPermission = useCallback(async () => {
    if (!navigator.geolocation) {
      setPermission('unsupported');
      setError('Location is not available on this device.');
      return;
    }
    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({ name: 'geolocation' });
        setPermission(status.state);
        const onChange = () => setPermission(status.state);
        status.addEventListener?.('change', onChange);
        return () => status.removeEventListener?.('change', onChange);
      } catch {
        setPermission('unknown');
      }
    } else {
      setPermission('unknown');
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void refreshPermission().then(cleanup => {
      if (disposed) cleanup?.();
      else unsubscribe = cleanup;
    });
    return () => { disposed = true; unsubscribe?.(); };
  }, [refreshPermission]);

  const requestLocation = useCallback(async () => {
    if (!agreed || !identity) return null;
    const current = generation.current;
    if (!navigator.geolocation) {
      setPermission('unsupported');
      setError('Location is not available on this device.');
      return null;
    }
    setChecking(true);
    setError(null);
    try {
      const next = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        });
      });
      if (current !== generation.current) return null;
      setPosition(next);
      setPermission('granted');
      setError(null);
      return next;
    } catch (reason) {
      if (current !== generation.current) return null;
      const message = geolocationErrorMessage(reason as GeolocationPositionError);
      setError(message);
      setPosition(null);
      if (reason && typeof reason === 'object' && 'code' in reason
        && (reason as GeolocationPositionError).code === (reason as GeolocationPositionError).PERMISSION_DENIED) {
        setPermission('denied');
      }
      return null;
    } finally {
      if (current === generation.current) setChecking(false);
    }
  }, [agreed, identity]);

  function setConsent(next: boolean) {
    setAgreed(next);
    generation.current++;
    setChecking(false);
    if (!next) {
      setPosition(null);
    }
  }

  const ready = agreed && permission === 'granted' && Boolean(position);

  return {
    agreed,
    setConsent,
    permission,
    position,
    error,
    checking,
    ready,
    requestLocation,
    refreshPermission,
  };
}

export function PortalLocationConsentCard({
  agreed,
  permission,
  error,
  checking,
  ready,
  onConsentChange,
  onEnableLocation,
}: {
  agreed: boolean;
  permission: LocationReady['permission'];
  error: string | null;
  checking: boolean;
  ready: boolean;
  onConsentChange: (value: boolean) => void;
  onEnableLocation: () => void;
}) {
  return (
    <section className="rounded-2xl border border-white/10 bg-black/25 p-5">
      <div className="flex items-start gap-3">
        <div className={cn(
          'mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl border',
          ready
            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
            : 'border-amber-400/40 bg-amber-500/10 text-amber-100',
        )}
        >
          {ready ? <MapPin className="size-5" /> : <MapPinOff className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-white">Location for check-in</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Keep location on during check-in so supervisors can confirm you’re on site.
          </p>
        </div>
      </div>

      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-[var(--portal-accent)]"
          checked={agreed}
          onChange={(event) => onConsentChange(event.target.checked)}
        />
        <span className="text-zinc-200">
          I agree to share my live location with the volunteer desk at check-in.
        </span>
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className="h-11"
          disabled={!agreed || checking}
          onClick={onEnableLocation}
        >
          <RefreshCw className={cn('size-4', checking && 'animate-spin')} />
          {checking ? 'Checking…' : ready ? 'Refresh location' : 'Turn on location'}
        </Button>
        <p className="text-xs text-zinc-500">

          <span className={ready ? 'text-emerald-300' : 'text-amber-200'}>
            {!agreed
              ? 'Agreement required'
              : permission === 'denied'
                ? 'Permission blocked'
                : permission === 'unsupported'
                  ? 'Not supported'
                  : ready
                    ? 'On and ready'
                    : 'Location needed'}
          </span>
        </p>
      </div>

      {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
      {ready ? (
        <p className="mt-3 text-sm text-emerald-200">
          Location is on. You can check in to your shifts below.
        </p>
      ) : (
        <p className="mt-3 text-sm text-amber-100">
          Check-in requires consent and location access.
        </p>
      )}
    </section>
  );
}
