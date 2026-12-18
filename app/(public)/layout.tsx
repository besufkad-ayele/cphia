import type { Metadata } from 'next';

/* The public home's own title and link preview. */
export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL) : undefined,
  title: 'Volunteer for Ethiopia · Ethiopia Volunteers',
  description:
    'Register once, join a volunteer cohort for summits, conferences and community events in Addis Ababa, and check your status any time.',
  openGraph: {
    title: 'Volunteer for Ethiopia',
    description: 'Given freely, done together, for the country. Register with Ethiopia Volunteers.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Volunteer for Ethiopia',
    description: 'Given freely, done together, for the country. Register with Ethiopia Volunteers.',
  },
};

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
