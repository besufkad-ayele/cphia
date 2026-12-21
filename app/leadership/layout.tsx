import { InstallProvider } from '@/components/pwa/use-pwa-install';
import { InstallGate } from '@/components/pwa/install-gate';
import { appMetadata, appViewport } from '@/app/lib/pwa-metadata';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

// Captains and supervisors use the COP 32 Admin app: same name, icon and offline screen.
export const metadata: Metadata = {
  title: 'COP 32 Admin · My team',
  ...appMetadata('admin'),
};

export const viewport: Viewport = appViewport('admin');

export default function LeadershipLayout({ children }: { children: ReactNode }) {
  return (
    <InstallProvider app="admin">
      <InstallGate app="admin">{children}</InstallGate>
    </InstallProvider>
  );
}
