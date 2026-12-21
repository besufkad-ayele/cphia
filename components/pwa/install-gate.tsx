'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { isStandalone, usePwaInstall, type PwaApp } from './use-pwa-install';
import { installNeed, type InstallNeed } from './install-rules';

// Each app's install screen shows its real icon. The screen colour is a darker shade
// where needed so the white text stays readable (the gold icon is too light for it).
const look = {
  portal: {
    name: 'COP 32 Volunteer',
    color: '#186059',
    icon: '/app-icons/volunteer-192.png',
    button: 'Install Volunteer app',
    why: 'Location checks, alerts and shift reminders work only in the app.',
  },
  leads: {
    name: 'COP 32 Leads',
    color: '#7a5c1c',
    icon: '/app-icons/leads-192.png',
    button: 'Install Leads app',
    why: 'Your team, the live map, alerts and messages work only in the app.',
  },
  admin: {
    name: 'COP 32 Admin',
    color: '#1a5e3a',
    icon: '/app-icons/admin-192.png',
    button: 'Install Admin app',
    why: 'The live map, alerts and desk screens work only in the app.',
  },
} as const;

function ShareIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline -mt-1">
      <path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

/**
 * On phones and tablets, the volunteer and staff pages are used only inside the installed
 * app. Sign-in stays open; after it, in a browser tab, the pages are covered by this screen, which shows how to install it
 * (or, in a browser built into another app, how to open the page in Chrome or Safari).
 * Computers keep working in the browser. NEXT_PUBLIC_REQUIRE_INSTALL=off turns it off.
 */
export function InstallGate({ app, children }: { app: PwaApp; children: ReactNode }) {
  const { canPrompt, install, secure } = usePwaInstall();
  const [need, setNeed] = useState<InstallNeed | null>(null);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setNeed(
      installNeed({
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        maxTouchPoints: navigator.maxTouchPoints,
        standalone: isStandalone(),
      }),
    );
  }, []);

  // Sign-in pages stay open: people sign in first, then install.
  const signIn = /\/login\/?$/.test(usePathname() ?? '');
  const gated = process.env.NEXT_PUBLIC_REQUIRE_INSTALL !== 'off' && !signIn && !!need && need.kind !== 'none';
  useEffect(() => {
    if (gated) heading.current?.focus();
  }, [gated, done]);

  const { name, color, why, icon, button: buttonText } = look[app];
  // Colours are inline on purpose: the site's light and dark themes recolour Tailwind's
  // white text and background classes, which made this screen unreadable.
  const step = 'flex gap-3 rounded-2xl p-4 text-left';
  const stepStyle = { background: 'rgba(255,255,255,0.12)', color: '#ffffff' };
  const num = 'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold';
  const numStyle = { background: '#f2a93b', color: '#111827' };
  const white = { color: '#ffffff' };
  const soft = { color: 'rgba(255,255,255,0.86)' };
  const button = { background: '#f2a93b', color: '#111827' };

  return (
    <>
      <div inert={gated || undefined} className="contents">
        {children}
      </div>
      {gated && need ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-gate-title"
          className="fixed inset-0 z-[1000] overflow-y-auto"
          style={{ background: color, color: '#ffffff', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="mx-auto flex min-h-full max-w-sm flex-col items-center justify-center gap-5 px-6 py-10 text-center">
            <img src={icon} width={88} height={88} alt="" className="rounded-[22px] shadow-lg" style={{ boxShadow: '0 0 0 2px rgba(255,255,255,0.45)' }} />
            {need.kind === 'switch' ? (
              <>
                <h1 id="install-gate-title" ref={heading} tabIndex={-1} className="text-2xl font-semibold leading-tight outline-none" style={white}>
                  Open this page in {need.ios ? 'Safari' : 'Chrome'}
                </h1>
                <p style={soft}>
                  You opened the link inside another app. Its built-in browser can&apos;t install {name}.
                </p>
                <ol className="grid w-full gap-3">
                  <li className={step} style={stepStyle}><span className={num} style={numStyle}>1</span><span>{need.ios
                    ? <>Tap <strong>⋯</strong> or the compass icon, then <strong>Open in Safari</strong>.</>
                    : <>Tap <strong>⋮</strong> in the top corner, then <strong>Open in Chrome</strong> or <strong>Open in browser</strong>.</>}</span></li>
                  <li className={step} style={stepStyle}><span className={num} style={numStyle}>2</span><span>No such option? Copy the link and paste it into {need.ios ? 'Safari' : 'Chrome'}.</span></li>
                </ol>
                <button
                  type="button"
                  className="min-h-12 w-full rounded-full px-6 font-semibold" style={button}
                  onClick={() => void navigator.clipboard?.writeText(location.href).then(() => setCopied(true), () => setCopied(false))}
                >
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
              </>
            ) : done ? (
              <>
                <h1 id="install-gate-title" ref={heading} tabIndex={-1} className="text-2xl font-semibold leading-tight outline-none" style={white}>
                  {name} is installed
                </h1>
                <p style={soft}>Open it from your home screen to continue. You can close this browser tab.</p>
              </>
            ) : (
              <>
                <h1 id="install-gate-title" ref={heading} tabIndex={-1} className="text-2xl font-semibold leading-tight outline-none" style={white}>
                  Install {name} to continue
                </h1>
                <p style={soft}>{why} It takes a few seconds.</p>
                {!secure ? (
                  <p className="rounded-2xl p-4 text-sm" style={stepStyle}>Open the https:// address of this site: phones only install apps from a secure address.</p>
                ) : null}
                {need.ios ? (
                  <ol className="grid w-full gap-3">
                    <li className={step} style={stepStyle}><span className={num} style={numStyle}>1</span><span>Tap <strong>Share</strong> <ShareIcon /> at the bottom of Safari (in Chrome, at the top right).</span></li>
                    <li className={step} style={stepStyle}><span className={num} style={numStyle}>2</span><span>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</span></li>
                    <li className={step} style={stepStyle}><span className={num} style={numStyle}>3</span><span>Open <strong>{name}</strong> from your home screen. On iPhone you sign in once more inside the app.</span></li>
                  </ol>
                ) : canPrompt ? (
                  <button
                    type="button"
                    className="min-h-12 w-full rounded-full px-6 text-lg font-semibold" style={button}
                    onClick={() => void install().then((r) => setDone(r.ok))}
                  >
                    {buttonText}
                  </button>
                ) : (
                  <ol className="grid w-full gap-3">
                    <li className={step} style={stepStyle}><span className={num} style={numStyle}>1</span><span>Tap <strong>⋮</strong> in the top corner of the browser.</span></li>
                    <li className={step} style={stepStyle}><span className={num} style={numStyle}>2</span><span>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</span></li>
                    <li className={step} style={stepStyle}><span className={num} style={numStyle}>3</span><span>Open <strong>{name}</strong> from your home screen.</span></li>
                  </ol>
                )}
              </>
            )}
            <p className="text-xs" style={{ color: 'rgba(255,255,255,0.72)' }}>On a computer you can keep using this site in the browser.</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
