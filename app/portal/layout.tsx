import { BrandLogo } from '@/components/brand/brand-logo';
import './portal.css';
import { PortalTracking } from '@/components/tracking/prompt';
import { InstallProvider } from '@/components/pwa/use-pwa-install';
import { ThemeToggle } from '@/components/theme-toggle';
import { AlertProvider, AlertIndicator } from '@/components/alerts/indicator';
import type { Metadata, Viewport } from 'next';
import { appMetadata, appViewport } from '@/app/lib/pwa-metadata';
import type { ReactNode } from 'react';
import { PortalTabs } from '@/components/courses/portal-tabs';
import { InstallAppButton } from '@/components/pwa/install-app-button';
import { InstallGate } from '@/components/pwa/install-gate';

export const metadata: Metadata = {
  title: 'Ethiopia Volunteers Portal',
  description: 'Volunteer portal for forms, deployment, and check-in.',
  ...appMetadata('portal'),
};

export const viewport: Viewport = appViewport('portal');

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <InstallProvider app="portal">
    <InstallGate app="portal">
    <AlertProvider portal practice={process.env.NODE_ENV==='development' && process.env.TRACKING_MODE==='sample'}>
    <div className="portal-shell flex min-h-screen bg-[radial-gradient(circle_at_top,_#1a2332,_#0b0f14_55%)] text-zinc-100">
      <PortalTabs />
      <div className="mx-auto w-full min-w-0 max-w-3xl has-[.volunteer-home]:max-w-5xl px-4 py-5 lg:px-7 max-md:not-first:pb-[calc(9rem+env(safe-area-inset-bottom))]">
        <div className="mb-5 flex items-center justify-end gap-2">
          <div className="mr-auto flex min-w-0 items-center gap-2">
            <BrandLogo variant="mark" tone="auto" alt="Ethiopia Volunteers" className="size-10 shrink-0 object-contain" />
            <span className="hidden text-sm font-semibold min-[450px]:inline">Volunteer portal</span>
          </div>
          <InstallAppButton
            app="portal"
            className="w-auto border-white/15 bg-white/5 text-white"
          />
          <ThemeToggle />
          <AlertIndicator />
        </div>
        <PortalTracking />
        {children}
      </div>
    </div>
    </AlertProvider>
    </InstallGate>
    </InstallProvider>
  );
}
