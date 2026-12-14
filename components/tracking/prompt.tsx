'use client';
import { foregroundInterval } from '@/app/lib/tracking/venue';
import { useEffect, useRef, useState } from 'react';
import { useBoard } from './client';
import { CheckCard, TeamAlert } from './check-card';
import { minute, type Row, type Fix } from '@/app/lib/tracking/model';
import './tracking.css';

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
  const [pair, setPair] = useState('');
  const queue = useRef<{ id: string; fix: Fix; check: string } | null>(null);
  const row = data?.rows.find((r) => r.id === sharing);
  async function report(r: Row, foreground = false) {
    if (
      document.hidden ||
      Date.now() >= r.end ||
      r.duty === 'Break' ||
      (!foreground && consent !== r.pending?.id)
    )
      return;
    setLocating(true);
    try {
      const check = r.pending?.id;
      const fix = await getPosition();
      if (document.hidden || Date.now() >= r.end || (!foreground && !check)) return;
      if (!foreground && !navigator.onLine) {
        queue.current = { id: r.id, fix, check: check! };
        setMessage('Offline. Keep this page open to retry within five minutes.');
        return;
      }
      const ok = await send({ action: 'share', id: r.id, consent: true, foreground, check, fix });
      if (ok && !foreground) {
        queue.current = null;
        setConsent('');
      }
    } catch (e) {
      share('');
      if (foreground) await send({ action: 'stream', id: r.id, on: false });
      else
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
    if (!row?.stream || row.duty === 'Break' || !row.consent) return;
    const timer = setTimeout(
      () => {
        if (!document.hidden && !busy && !locating) void report(row, true);
      },
      Math.max(1000, foregroundInterval - (Date.now() - (row.last?.received || 0))),
    );
    return () => clearTimeout(timer);
  });
  async function push() {
    try {
      const reg = await navigator.serviceWorker.register(view === 'lead' ? '/sw-admin.js' : '/sw-portal.js', {
        scope: view === 'lead' ? '/admin/' : '/portal/',
      });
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
            active={sharing === r.id && !!r.stream && r.duty !== 'Break'}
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
            {sharing === r.id && r.stream && (
              <button
                disabled={busy || locating}
                onClick={async () => {
                  if (await send({ action: 'stream', id: r.id, on: false })) share('');
                }}
              >
                Stop foreground sharing
              </button>
            )}
            <details>
              <summary className="cursor-pointer text-xs text-zinc-300">Location & privacy options</summary>
              <p className="my-2 text-xs text-zinc-300">
                Foreground sharing is optional and only works while this page is visible. It does not replace
                a requested check. Ending checks does not change attendance.
              </p>
              <div className="flex flex-wrap gap-2">
                {r.consent && r.duty !== 'Break' && !(sharing === r.id && r.stream) && (
                  <button
                    disabled={busy || locating}
                    onClick={async () => {
                      if (await send({ action: 'stream', id: r.id, on: true })) share(r.id);
                    }}
                  >
                    Share every 10 seconds while this page is visible
                  </button>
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
