'use client';
import { usePathname } from 'next/navigation';
import { registerWorkspaceWorker } from '@/components/pwa/workers';
import { nextReading } from '@/app/lib/tracking/automation';
import { useEffect, useRef, useState } from 'react';
import { useBoard } from './client';
import { CheckCard, TeamAlert } from './check-card';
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
  async function report(r: Row, foreground = false, start = false) {
    if (
      document.hidden ||
      Date.now() >= r.end ||
      r.duty === 'Break' ||
      (!foreground && !start && consent !== r.pending?.id)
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
          <a className="text-amber-200 underline" href="/admin/floor?tab=checks">
            My team →
          </a>
        </div>
      )}
      <TeamAlert alerts={data.alerts || 0} assistance={data.assistance || 0} />
      {data.rows.map((r) => {
        const c = r.pending;
        return (
          <CheckCard
            background={r.background}
            active={!r.background && sharing === r.id && !!r.stream && r.duty !== 'Break'}
            key={r.id}
            r={r}
            now={data.now}
            retention={data.settings.retention}
            agreed={consent === c?.id}
            agree={(v) => setConsent(v && c ? c.id : '')}
            busy={busy}
            locating={locating}
            submit={() => void report(r)}
            assist={() => {
              queue.current = null;
              share('');
              setConsent('');
              void send({ action: 'decline', id: r.id, check: c?.id, inPerson: true });
            }}
          >
            {r.monitor === 'Break overdue' ? (
              <p role="status">Check in with your lead when you return from break. Sharing is off.</p>
            ) : (
              r.monitor && (
                <p className="text-sm" role="status">
                  {r.monitor === 'Stale'
                    ? 'Last position is out of date. Open this screen to refresh sharing or request help.'
                    : r.monitor === 'Checking boundary'
                      ? 'Checking a possible zone departure.'
                      : 'You appear outside your assigned zone. Check with your lead.'}
                </p>
              )
            )}
            {!r.stream && r.duty !== 'Break' && (
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  disabled={busy || locating || (mobile?.id === r.id && mobile.expires > data.now)}
                  checked={replay === r.id}
                  onChange={(e) => setReplay(e.target.checked ? r.id : '')}
                />
                Optional · Allow authorized managers to replay my GPS route for up to{' '}
                {Math.min(7, data.settings.retention)} days when I start shift sharing or pair my phone.
              </label>
            )}
            {data.mobileEnabled && r.duty !== 'Break' && !r.stream && (
              <details className="my-2 rounded-xl border border-current/15 p-3">
                <summary className="cursor-pointer font-medium">Pair CPHIA Shift for background GPS</summary>
                <p className="my-2 text-sm">
                  Use your own phone. Pairing does not start GPS. In the native app, confirm sharing for this
                  shift, including while locked. Keep the code private.
                </p>
                {mobile?.id === r.id && mobile.expires > data.now ? (
                  <div className="space-y-2">
                    <code className="block break-all select-all">{mobile.code}</code>
                    <p>
                      Single use · valid for up to five minutes · Route playback{' '}
                      {mobile.replay ? 'enabled' : 'off'} for this code
                    </p>
                    <button
                      disabled={busy}
                      onClick={async () => {
                        if (await send({ action: 'stream', id: r.id, on: false })) setMobile(undefined);
                      }}
                    >
                      Cancel pairing
                    </button>
                  </div>
                ) : (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      const result = await send({ action: 'mobileCode', id: r.id, replay: replay === r.id });
                      if (result?.code) {
                        setMobile({
                          id: r.id,
                          code: result.code,
                          expires: result.expires,
                          replay: replay === r.id,
                        });
                        setReplay('');
                      }
                    }}
                  >
                    Get pairing code
                  </button>
                )}
              </details>
            )}
            {r.duty !== 'Break' && !r.background && !(sharing === r.id && r.stream) && (r.consent || c) && (
              <div className="my-2 rounded-xl border border-current/15 p-3">
                <p className="mb-2 text-xs">
                  Optional GPS for {r.space}. Assigned leads and authorized admins see your last position.
                  Updates every {data.settings.moving}–{data.settings.stationary} seconds while visible.
                  Locking your phone or switching apps pauses updates. Breaks and shift end stop sharing.
                  Scheduled checks use these updates. Manual requests stay separate. Records kept for{' '}
                  {data.settings.retention} days. You can stop anytime.
                </p>
                <button
                  disabled={busy || locating || (!!sharing && sharing !== r.id && !!row?.stream)}
                  onClick={() => void report(r, !c, true)}
                >
                  Share for this shift while open
                </button>
              </div>
            )}
            {r.stream && (
              <button
                disabled={busy || locating}
                onClick={async () => {
                  share('');
                  void send({ action: 'stream', id: r.id, on: false });
                }}
              >
                {r.background ? 'Stop background sharing' : 'Stop foreground sharing'}
              </button>
            )}
            <details>
              <summary className="cursor-pointer text-xs text-zinc-300">Location & privacy options</summary>
              <p className="my-2 text-xs text-zinc-300">
                Foreground sharing is optional and only works while this page is visible. It does not replace
                a separate manual check. Ending checks does not change attendance.
              </p>
              <div className="flex flex-wrap gap-2">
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
                    if (confirm('End location checks for this shift? Attendance will not change.')) {
                      queue.current = null;
                      share('');
                      void send({ action: 'duty', id: r.id, duty: 'Checked out' });
                    }
                  }}
                >
                  End location checks
                </button>
              </div>
            </details>
          </CheckCard>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {data.pushKey && <button onClick={push}>Enable browser reminders</button>}
        {data.telegram &&
          !data.linked &&
          (pair ? (
            <a href={pair} target="_blank" rel="noreferrer">
              Start Telegram bot
            </a>
          ) : (
            <button onClick={async () => setPair((await send({ action: 'pair' }))?.url || '')}>
              Link Telegram
            </button>
          ))}
        {(data.linked || data.pushKey) && (
          <button onClick={() => send({ action: 'unlink' })}>Disconnect notifications</button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
