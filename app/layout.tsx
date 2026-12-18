import type { Metadata, Viewport } from 'next';
import './globals.css';
import './workspace-theme.css';
import { Fraunces, Plus_Jakarta_Sans } from 'next/font/google';
import { BrandTransitionGate } from '@/components/brand/brand-transition-gate';
import { cn } from '@/lib/utils';
import { Toaster } from '@/components/ui/sonner';

/* the landing's faces, for every page: Plus Jakarta Sans for text, Fraunces for headings */
const sans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const heading = Fraunces({
  subsets: ['latin'],
  variable: '--font-heading',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Ethiopia Volunteers',
  description: 'Register once to volunteer at summits, conferences and community events in Addis Ababa, and check your status any time.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1a5e3a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={cn('light font-sans', sans.variable, heading.variable)}>
      <head>
        {/* Restore the saved palette before the first frame, even on static routes. */}
        <script dangerouslySetInnerHTML={{ __html:
          "try{localStorage.removeItem('cphia.admin.login');if(localStorage.getItem('cphia.theme')==='dark')document.documentElement.dataset.workspaceTheme='dark'}catch{}"
        }} />
      </head>
      <body>
        {children}
        <BrandTransitionGate />
        <Toaster />
      </body>
    </html>
  );
}
