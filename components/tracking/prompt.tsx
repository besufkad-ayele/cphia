'use client';
import { usePathname } from 'next/navigation';
import { registerWorkspaceWorker } from '@/components/pwa/workers';
import { nextReading } from '@/app/lib/tracking/automation';
import { useEffect, useRef, useState } from 'react';
import { useBoard } from './client';
import { TeamAlert } from './check-card';
import { InstallHint, SimpleCard } from './simple-card';
import { minute, type Row, type Fix } from '@/app/lib/tracking/model';
import './tracking.css';

export function PortalTracking() {
  const path = usePathname();
  return path === '/portal/login' ? null : <LocationPrompt view="portal" />;
}

function getPosition(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: p.coords.accuracy,
          captured: Math.floor(p.timestamp),
        }),
      reject,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  });
}
export function LocationPrompt({ view }: { view: 'portal' | 'lead' }) {
  const path = usePathname();
  const teamUrl = path?.startsWith('/leadership') ? '/leadership?tab=checks' : '/admin/floor?tab=checks';
  const { data, send, busy, message, setMessage, refresh, error } = useBoard(view);
  const [consent, setConsent] = useState(''),
    [sharing, share] = useState(''),
    [locating, setLocating] = useState(false);
  const [replay, setReplay] = useState('');
  const [mobile, setMobile] = useState<{ id: string; code: string; expires: number; replay: boolean }>();
  const [pair, setPair] = useState('');
  const queue = useRef<{ id: string; fix: Fix; check: string } | null>(null);
  const row = data?.rows.find((r) => r.id === sharing);
  const due = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // direct: the person tapped the main button for this check, which is their consent for it.
  async function report(r: Row, foreground = false, start = false, direct = false) {
    if (
      document.hidden ||
      Date.now() >= r.end ||
      r.duty === 'Break' ||
      (!foreground && !start && !direct && consent !== r.pending?.id)
    )
      return;
    setLocating(true);
    try {
      const check = r.pending?.id;
      if (!window.isSecureContext || !navigator.geolocation) {
        share('');
        setMessage('Open the HTTPS site in Safari or Chrome and allow location access.');
        return;
      }
      const fix = await getPosition();
      if (!mounted.current) return;
      if (document.hidden || Date.now() >= r.end || (!foreground && !check)) return;
      if (start && !navigator.onLine) {
        setMessage('Reconnect to start sharing for this shift.');
        return;
      }
      if (!foreground && !navigator.onLine) {
        queue.current = { id: r.id, fix, check: check! };
        setMessage('Offline. Keep this page open to retry within five minutes.');
        return;
      }
      const ok = await send({
        action: 'share',
        id: r.id,
        consent: true,
        foreground,
        check,
        fix,
        shiftSharing: start,
        replay: start && replay === r.id,
      });
      if (ok && (foreground || start) && data) {
        due.current = Date.now() + nextReading(r.last?.fix, fix, data.settings) * 1000;
        if (start) {
          setReplay('');
          share(r.id);
          queue.current = null;
        }
      }
      if (ok && !foreground) {
        queue.current = null;
        setConsent('');
      }
    } catch (e) {
      share('');
      if (foreground && !start) await send({ action: 'stream', id: r.id, on: false });
      else if (!foreground)
        await send({
          action: 'decline',
          id: r.id,
          check: r.pending?.id,
          denied: (e as GeolocationPositionError).code === 1,
        });
      setMessage('GPS unavailable. Allow location and retry, or ask your lead for in-person verification.');
    } finally {
      setLocating(false);
    }
  }
  useEffect(() => {
    function reconnect() {
      const item = queue.current;
      queue.current = null;
      if (item && Date.now() - item.fix.captured < 5 * minute)
        void send({ ...item, action: 'share', consent: true });
      else void refresh();
    }
    window.addEventListener('online', reconnect);
    window.addEventListener('tracking:check-in', refresh);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('tracking:check-in', refresh);
    };
  });
  useEffect(() => {
    if (!row?.stream || row.background || row.duty === 'Break' || !row.consent || !data || locating || busy)
      return;
    const timer = setTimeout(
      () => {
        if (!document.hidden && navigator.onLine && Date.now() < row.end) {
          due.current = Date.now() + data.settings.moving * 1000;
          void report(row, true);
        }
      },
      Math.max(500, due.current - Date.now()),
    );
    return () => clearTimeout(timer);
  });
  // Keep the screen on while sharing, because browsers pause GPS when the screen locks.
  const live = !!row?.stream && !row.background && row.duty !== 'Break' && sharing === row.id;
  useEffect(() => {
    if (!live || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const take = async () => {
      if (document.hidden || stopped) return;
      lock = await navigator.wakeLock.request('screen').catch(() => undefined);
    };
    void take();
    document.addEventListener('visibilitychange', take);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release().catch(() => undefined);
    };
  }, [live]);
  async function push() {
    try {
      const reg = await registerWorkspaceWorker(view === 'lead' ? 'admin' : 'portal');
      if ((await Notification.requestPermission()) !== 'granted') throw Error();
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: data!.pushKey!,
      });
      await send({ action: 'push', subscription });
    } catch {
      setMessage('Notifications unavailable. Check site permissions and device support.');
    }
  }
  if (error && view === 'portal' && error.includes('active session')) return null;
  if (error)
    return (
      <div role="status" className="mb-3 text-sm text-amber-200">
        {error}{' '}
        <button className="underline" onClick={refresh}>
          Retry
        </button>
      </div>
    );
  if (!data || (!data.rows.length && !data.alerts && !data.assistance)) return null;
  return (
    <section aria-label="My location checks" className="tracking mb-4 grid gap-3">
      {view === 'lead' && !!data.rows.length && (
        <div className="flex items-center justify-between">
          <b>My checks</b>
          <a className="text-amber-200 underline" href={teamUrl}>
            My team →
          </a>
        </div>
      )}
      <TeamAlert
        alerts={data.alerts || 0}
        assistance={data.assistance || 0}
        onReview={() => window.location.assign(teamUrl)}
      />
      {data.rows.map((r) => {
        const c = r.pending;
        const active = !r.background && sharing === r.id && !!r.stream && r.duty !== 'Break';
        const paused = !!r.stream && !r.background && r.duty !== 'Break' && sharing !== r.id;
        return (
          <SimpleCard
            key={r.id}
            r={r}
            now={data.now}
            active={active || !!r.background}
            paused={paused}
            busy={busy}
            locating={locating}
            onShare={() => void (active ? report(r, !c, false, true) : report(r, !c, true))}
            onStop={() => {
              share('');
              void send({ action: 'stream', id: r.id, on: false });
            }}
            onHelp={() => {
              queue.current = null;
              share('');
              setConsent('');
              void send({ action: 'decline', id: r.id, check: c?.id, inPerson: true });
            }}
          >
            {r.monitor === 'Break overdue' && <p role="status" className="text-amber-200">Break over · tell your lead</p>}
            {r.monitor === 'Stale' && !c && <p role="status" className="text-amber-200">Location out of date</p>}
            <details>
              <summary className="cursor-pointer text-sm">More</summary>
              <div className="mt-3 grid gap-3 text-sm">
                {!r.stream && r.duty !== 'Break' && (
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      disabled={busy || locating || (mobile?.id === r.id && mobile.expires > data.now)}
                      checked={replay === r.id}
                      onChange={(e) => setReplay(e.target.checked ? r.id : '')}
                    />
                    Let managers replay my route ({Math.min(7, data.settings.retention)} days)
                  </label>
                )}
                {data.mobileEnabled && r.duty !== 'Break' && !r.stream && (
                  <div className="grid gap-2">
                    <b>Background GPS app</b>
                    {mobile?.id === r.id && mobile.expires > data.now ? (
                      <>
                        <code className="block break-all select-all">{mobile.code}</code>
                        <small>One use · 5 min · route replay {mobile.replay ? 'on' : 'off'}</small>
                        <button
                          disabled={busy}
                          onClick={async () => {
                            if (await send({ action: 'stream', id: r.id, on: false })) setMobile(undefined);
                          }}
                        >
                          Cancel pairing
                        </button>
                      </>
                    ) : (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          const result = await send({ action: 'mobileCode', id: r.id, replay: replay === r.id });
                          if (result?.code) {
                            setMobile({ id: r.id, code: result.code, expires: result.expires, replay: replay === r.id });
                            setReplay('');
                          }
                        }}
                      >
                        Get pairing code
                      </button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {data.pushKey && <button onClick={push}>Reminders</button>}
                  {data.telegram &&
                    !data.linked &&
                    (pair ? (
                      <a href={pair} target="_blank" rel="noreferrer">
                        Open Telegram
                      </a>
                    ) : (
                      <button onClick={async () => setPair((await send({ action: 'pair' }))?.url || '')}>
                        Telegram
                      </button>
                    ))}
                  {(data.linked || data.pushKey) && (
                    <button onClick={() => send({ action: 'unlink' })}>Turn off alerts</button>
                  )}
                  {r.consent && (
                    <button
                      disabled={busy || locating}
                      onClick={() => {
                        queue.current = null;
                        share('');
                        void send({ action: 'withdraw', id: r.id });
                      }}
                    >
                      Withdraw consent
                    </button>
                  )}
                  <button
                    disabled={busy || locating}
                    onClick={() => {
                      if (confirm('End location checks for this shift? Attendance stays the same.')) {
                        queue.current = null;
                        share('');
                        void send({ action: 'duty', id: r.id, duty: 'Checked out' });
                      }
                    }}
                  >
                    End checks
                  </button>
                </div>
                <small className="text-zinc-400">
                  Updates every {data.settings.moving}–{data.settings.stationary} s while open · kept{' '}
                  {data.settings.retention} days · attendance never changes
                </small>
              </div>
            </details>
          </SimpleCard>
        );
      })}
      {view === 'portal' && <InstallHint />}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
