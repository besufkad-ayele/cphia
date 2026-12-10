'use client';

import { useEffect, useState } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export type PwaApp = 'portal' | 'admin';

const CONFIG: Record<
  PwaApp,
  { sw: string; scope: string; storageKey: string }
> = {
  portal: { sw: '/sw-portal.js', scope: '/portal/', storageKey: 'cphia.pwa.portal.installed' },
  admin: { sw: '/sw-admin.js', scope: '/admin/', storageKey: 'cphia.pwa.admin.installed' },
};

function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  if (typeof window === 'undefined') return false;
  const media = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = 'standalone' in navigator
    && Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return media || iosStandalone;
}

function isSecureInstallContext() {
  if (typeof window === 'undefined') return false;
  if (window.isSecureContext) return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function usePwaInstall(app: PwaApp) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [secure, setSecure] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const config = CONFIG[app];
    setIos(isIos());
    setSecure(isSecureInstallContext());
    const already = isStandalone() || window.localStorage.getItem(config.storageKey) === '1';
    setInstalled(already);
    setReady(true);

    if ('serviceWorker' in navigator && isSecureInstallContext()) {
      void navigator.serviceWorker.register(config.sw, { scope: config.scope }).catch(() => undefined);
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      window.localStorage.setItem(config.storageKey, '1');
      setInstalled(true);
      setDeferred(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [app]);

  async function install() {
    if (!deferred) return { ok: false as const, reason: 'unavailable' as const };
    await deferred.prompt();
    const choice = await deferred.userChoice;
    setDeferred(null);
    if (choice.outcome === 'accepted') {
      window.localStorage.setItem(CONFIG[app].storageKey, '1');
      setInstalled(true);
      return { ok: true as const };
    }
    return { ok: false as const, reason: 'dismissed' as const };
  }

  return {
    ready,
    installed,
    canPrompt: Boolean(deferred) && !installed,
    ios,
    secure,
    install,
  };
}
