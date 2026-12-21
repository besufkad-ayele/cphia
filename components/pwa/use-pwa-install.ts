'use client';

import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';

import { registerWorkspaceWorker, type PwaApp } from './workers';
export type { PwaApp } from './workers';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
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

function useInstallState(app: PwaApp) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [secure, setSecure] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setIos(isIos());
    setSecure(isSecureInstallContext());
    setInstalled(isStandalone());
    setReady(true);

    if ('serviceWorker' in navigator && isSecureInstallContext()) {
      void registerWorkspaceWorker(app).catch((error) => console.warn('Workspace worker registration failed', error));
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstalled(false);
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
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
    setDeferred(null);
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
        return { ok: true as const };
      }
      return { ok: false as const, reason: 'dismissed' as const };
    } catch {
      return { ok: false as const, reason: 'unavailable' as const };
    }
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

// Keep the one-use browser event alive when the mobile menu is closed.
const InstallContext = createContext<ReturnType<typeof useInstallState> | null>(null);

export function InstallProvider({ app, children }: { app: PwaApp; children: ReactNode }) {
  const value = useInstallState(app);
  return createElement(InstallContext.Provider, { value }, children);
}

export function usePwaInstall() {
  const state = useContext(InstallContext);
  if (!state) throw new Error('InstallAppButton requires InstallProvider');
  return state;
}
