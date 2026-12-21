import { InstallProvider } from '@/components/pwa/use-pwa-install';
import { InstallGate } from '@/components/pwa/install-gate';
import type { Metadata, Viewport } from 'next';
import { appMetadata, appViewport } from '@/app/lib/pwa-metadata';
import type { ReactNode } from 'react';
import AdminLayoutClient from './admin-layout-client';

export const metadata: Metadata = {
  title: 'Ethiopia Volunteers Desk',
  description: 'Operations desk for attendance, teams, volunteers, and floor control.',
  ...appMetadata('admin'),
};

export const viewport: Viewport = appViewport('admin');

export default function AdminLayout({ children }: { children: ReactNode }) {
  const sampleCourses = process.env.NODE_ENV === 'development' && process.env.TRACKING_MODE === 'sample';
  return (
    <InstallProvider app="admin">
      <InstallGate app="admin">
        <AdminLayoutClient sampleCourses={sampleCourses}>{children}</AdminLayoutClient>
      </InstallGate>
    </InstallProvider>
  );
}
