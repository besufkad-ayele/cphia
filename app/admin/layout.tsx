import { InstallProvider } from '@/components/pwa/use-pwa-install';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import AdminLayoutClient from './admin-layout-client';

export const metadata: Metadata = {
  title: 'Ethiopia Volunteers Desk',
  description: 'Operations desk for attendance, teams, volunteers, and floor control.',
  applicationName: 'Volunteers Desk',
  manifest: '/manifests/admin.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Volunteers Desk',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/icons/admin-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/admin-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/admin-180.png', sizes: '180x180', type: 'image/png' },
      { url: '/icons/admin-192.png', sizes: '192x192', type: 'image/png' },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: '#edf5f1',
  width: 'device-width',
  initialScale: 1,
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  const sampleCourses = process.env.NODE_ENV === 'development' && process.env.TRACKING_MODE === 'sample';
  return (
    <InstallProvider app="admin">
      <AdminLayoutClient sampleCourses={sampleCourses}>{children}</AdminLayoutClient>
    </InstallProvider>
  );
}
