'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Siren } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { href } from '@/lib/app-href';
import { type Notice, alertSummary } from '@/app/lib/alerts/model';
import { cast, practiceDesk } from '@/app/lib/alerts/practice';

type Summary = ReturnType<typeof alertSummary> & { notices?: Notice[] };
function useAlertState(practice: boolean, portal: boolean) {
  const [demo] = useState(() => (practice ? practiceDesk() : null));
  const [role, setRole] = useState(portal ? 1 : 0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const openInbox = useRef<null | (() => void)>(null);
  return { demo, role, setRole, summary, setSummary, openInbox, portal };
}
export const AlertContext = createContext<ReturnType<typeof useAlertState> | null>(null);
export function AlertProvider({
  children,
  practice,
  portal = false,
}: {
  children: ReactNode;
  practice: boolean;
  portal?: boolean;
}) {
  const state = useAlertState(practice, portal);
  const pending = state.summary?.pending;
  // The number of alerts awaiting a response, on the installed app's icon where the phone
  // supports it (Android, and iPhone 16.4+ once notifications are allowed).
  useEffect(() => {
    if (state.demo || pending === undefined) return;
    const nav = navigator as Navigator & {
      setAppBadge?: (count: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const done = pending > 0 ? nav.setAppBadge?.(pending) : nav.clearAppBadge?.();
    done?.catch(() => {});
  }, [pending, state.demo]);
  return <AlertContext.Provider value={state}>{children}</AlertContext.Provider>;
}
export function AlertButton({
  summary,
  onClick,
  url,
}: {
  summary: Summary | null;
  onClick: () => void;
  url?: string;
}) {
  const label = summary
    ? summary.pending +
      (summary.pending === 1 ? ' alert' : ' alerts') +
      ' awaiting response. Open Alert Center'
    : 'Open Alert Center. Count unavailable.';
  const className =
    'relative inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-red-400/50 bg-red-600/20 text-red-400 hover:bg-red-600/35 focus-visible:outline-2 print:hidden';
  const icon = (
    <>
      <Siren size={22} aria-hidden />
      <span
        aria-live="polite"
        className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-bold leading-5 text-white ring-2 ring-zinc-950"
      >
        {summary?.pending ?? '–'}
      </span>
    </>
  );
  return url ? (
    <Link aria-label={label} title={label} className={className} href={href(url)}>
      {icon}
    </Link>
  ) : (
    <button type="button" aria-label={label} title={label} className={className} onClick={onClick}>
      {icon}
    </button>
  );
}
export function AlertMenuBadge() {
  const pending = useContext(AlertContext)?.summary?.pending;
  if (!pending) return null;
  return (
    <span className="min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs font-bold leading-5 text-white">
      {pending}
      <span className="sr-only"> awaiting response</span>
    </span>
  );
}

export function AlertIndicator({ leadership = false, inboxOpen = false }: {
  leadership?: boolean; inboxOpen?: boolean;
} = {}) {
  const path = usePathname();
  const { portal, summary, setSummary, demo, role, openInbox } = useContext(AlertContext)!;
  const dest = portal ? '/portal/alerts' : '/admin/alerts';
  const target = leadership ? '/leadership?view=alerts' : dest;
  const inCenter = inboxOpen || path === dest;
  const hidden = path === '/portal/login' || path === '/admin/login';
  useEffect(() => {
    if (hidden || inCenter) return;
    let active = true;
    async function check() {
      if (document.hidden) return;
      try {
        if (demo) {
          const board = demo(cast[role]);
          setSummary({
            ...alertSummary(board.items, cast[role].role === 'Volunteer'),
            notices: board.notices,
          });
          return;
        }
        const result = await fetch('/api' + dest + '?summary=1', {
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        const data = result.ok ? await result.json() : null;
        if (active) setSummary(data);
      } catch {
        if (active) setSummary(null);
      }
    }
    void check();
    const timer = setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [demo, role, path, dest, inCenter, hidden, setSummary]);
  if (hidden) return null;
  return (
    <>
      {!inCenter && summary?.notices?.length ? (
        <Link
          role="alert"
          href={href(target)}
          className="fixed left-1/2 top-16 z-50 grid w-[min(90vw,45rem)] -translate-x-1/2 gap-2 rounded-xl border border-red-500 bg-red-950 p-3 text-sm text-white shadow-lg"
        >
          {summary.notices.map((n) => (
            <span key={n.area ?? n.event}>
              <strong>{n.emergency ? 'Emergency mode' : 'Area notice'} · </strong>
              {n.message}
            </span>
          ))}
        </Link>
      ) : null}
      <AlertButton
        summary={summary}
        url={inCenter ? undefined : target + (summary?.privatePending ? (leadership ? '&private=1' : '?private=1') : '')}
        onClick={() => openInbox.current?.()}
      />
    </>
  );
}
