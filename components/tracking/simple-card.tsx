'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, MapPin, Pause, TriangleAlert } from 'lucide-react';
import { clock, minute, phase, type Row } from '@/app/lib/tracking/model';

const ago = (t: number, now: number) => {
  const m = Math.max(0, Math.floor((now - t) / minute));
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : clock(t);
};
const okStates = ['Inside', 'Verified in person', 'No boundary'];

/**
 * One-tap location card. The server still decides every verdict, deadline and escalation;
 * this only shows the current state and one main action.
 */
export function SimpleCard({
  r,
  now,
  active,
  paused,
  busy,
  locating,
  sending = false,
  onShare,
  onStop,
  onHelp,
  children,
}: {
  r: Row;
  now: number;
  active: boolean;
  paused: boolean;
  busy: boolean;
  locating: boolean;
  sending?: boolean;
  onShare: () => void;
  onStop: () => void;
  onHelp: () => void;
  children?: ReactNode;
}) {
  const [tick, setTick] = useState(0);
  const c = r.pending;
  useEffect(() => {
    if (!c) return;
    const start = Date.now();
    const timer = setInterval(() => setTick(Date.now() - start), 1000);
    return () => clearInterval(timer);
  }, [c?.id, now]);
  const time = now + (c ? tick : 0);
  const level = c ? phase(c, time) : 0;
  const left = c ? Math.max(0, Math.ceil((c.flag - time) / 1000)) : 0;
  const fix = r.last?.fix;
  const ok = okStates.includes(r.status);
  const breakTime = r.duty === 'Break';

  let icon = <MapPin aria-hidden size={22} />;
  let title: string = r.status;
  let detail = fix ? 'Sent ' + ago(fix.captured, now) : 'Not shared yet';
  let tone = '';
  if (c) {
    icon = <TriangleAlert aria-hidden size={22} />;
    title = level >= 3 ? 'Check missed' : c.kind === 'Manual' ? 'Your lead asked' : 'Location check';
    detail = level >= 3 ? 'Share now' : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' left';
    tone = level >= 3 ? 'text-rose-300' : 'text-amber-200';
  }
  if (sending) {
    title = 'Sending…';
    detail = 'Retrying automatically';
    tone = 'text-amber-200';
  } else if (c) {
    /* check state set above */
  } else if (paused) {
    icon = <Pause aria-hidden size={22} />;
    title = 'Paused';
    detail = 'Tap Resume';
  } else if (ok) {
    icon = <CheckCircle2 aria-hidden size={22} />;
    title = r.status === 'Inside' ? 'Inside' : r.status;
    tone = 'text-emerald-300';
  } else if (r.status === 'Outside') tone = 'text-rose-300';

  return (
    <section className="check-card" aria-label={'Location · ' + r.space}>
      <p className="text-xs text-zinc-400">
        {r.space} · until {clock(r.end)}
      </p>
      <div className="flex items-center gap-3">
        <span className={tone}>{icon}</span>
        <div className="min-w-0">
          <h3 aria-live="polite" className={'text-lg font-semibold ' + tone}>
            {title}
          </h3>
          <p className="text-sm text-zinc-400 tabular-nums">
            {detail}
            {active && !c ? ' · Live' : ''}
          </p>
        </div>
      </div>
      {breakTime ? (
        <p className="text-sm text-zinc-400">On break · sharing off</p>
      ) : (
        <>
          <button className="check-share min-h-12 w-full" disabled={busy || locating} onClick={onShare}>
            {locating ? 'Locating…' : paused ? 'Resume' : active && !c ? 'Send now' : 'Share location'}
          </button>
          <div className="flex flex-wrap gap-2">
            {c && !c.inPerson && (
              <button disabled={busy || locating} onClick={onHelp}>
                Need help
              </button>
            )}
            {(active || paused) && (
              <button disabled={busy || locating} onClick={onStop}>
                Stop
              </button>
            )}
          </div>
          {c?.inPerson && <p className="text-sm text-amber-200">Help requested · your lead will come</p>}
        </>
      )}
      <small className="text-xs text-zinc-400">Seen by your captain and admins</small>
      {children}
    </section>
  );
}

type InstallEvent = Event & { prompt: () => Promise<void> };

/** Home-screen shortcut. Chrome and Android offer a prompt; iPhone needs the Share menu. */
export function InstallHint() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent));
    const keep = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', keep);
    return () => window.removeEventListener('beforeinstallprompt', keep);
  }, []);
  if (event)
    return (
      <button
        onClick={async () => {
          await event.prompt().catch(() => undefined);
          setEvent(null);
        }}
      >
        Add to home screen
      </button>
    );
  if (ios) return <small className="text-xs text-zinc-400">Add to home screen: Share › Add to Home Screen</small>;
  return null;
}
