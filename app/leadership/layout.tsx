import { InstallProvider } from '@/components/pwa/use-pwa-install';
import { InstallGate } from '@/components/pwa/install-gate';
import { appMetadata, appViewport } from '@/app/lib/pwa-metadata';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

// Captains and supervisors have their own app, COP 32 Leads (gold icon).
export const metadata: Metadata = {
  title: 'COP 32 Leads · My team',
  ...appMetadata('leads'),
};

export const viewport: Viewport = appViewport('leads');

export default function LeadershipLayout({ children }: { children: ReactNode }) {
  return (
    <InstallProvider app="leads">
      <InstallGate app="leads">{children}</InstallGate>
    </InstallProvider>
  );
}
