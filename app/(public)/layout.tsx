import type { Metadata } from 'next';

/* The public home's own title, preview and icons, so it reads as U-Report
   volunteering rather than the app-wide CPHIA registration. The icons are
   built by scripts/build-landing-icons.mjs. */
export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL) : undefined,
  title: 'Volunteer for Ethiopia · U-Report Volunteers',
  description:
    'Register once, join a volunteer cohort for summits, conferences and community events in Addis Ababa, and check your status any time.',
  openGraph: {
    title: 'Volunteer for Ethiopia',
    description: 'Given freely, done together, for the country. Register with U-Report Volunteers.',
    type: 'website',
  },
  icons: {
    icon: { url: '/landing/icon.png', type: 'image/png', sizes: '64x64' },
    apple: { url: '/landing/apple-icon.png', sizes: '180x180' },
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Volunteer for Ethiopia',
    description: 'Given freely, done together, for the country. Register with U-Report Volunteers.',
  },
};

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
