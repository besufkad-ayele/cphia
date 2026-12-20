import { InstallProvider } from '@/components/pwa/use-pwa-install';
import { appMetadata, appViewport } from '@/app/lib/pwa-metadata';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

// Captains and supervisors use the CPHIA Admin app: same name, icon and offline screen.
export const metadata: Metadata = {
  title: 'CPHIA Admin · My team',
  ...appMetadata('admin'),
};

export const viewport: Viewport = appViewport('admin');

export default function LeadershipLayout({ children }: { children: ReactNode }) {
  return <InstallProvider app="admin">{children}</InstallProvider>;
}
