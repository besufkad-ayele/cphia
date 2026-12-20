import type { Metadata, Viewport } from 'next';
import './globals.css';
import './workspace-theme.css';
import { Fraunces, Menbere, Noto_Serif_Ethiopic, Plus_Jakarta_Sans } from 'next/font/google';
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

/* their Ge'ez partners, picked from a side-by-side test: Menbere for text, Noto Serif Ethiopic
   for headings. Only Ethiopic glyphs, and fetched only when a page shows some. */
const ethiopicSans = Menbere({
  subsets: ['ethiopic'],
  variable: '--font-ethiopic-sans',
  display: 'swap',
  preload: false,
});

const ethiopicSerif = Noto_Serif_Ethiopic({
  subsets: ['ethiopic'],
  variable: '--font-ethiopic-serif',
  display: 'swap',
  preload: false,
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
    <html lang="en" suppressHydrationWarning className={cn('light font-sans', sans.variable, heading.variable, ethiopicSans.variable, ethiopicSerif.variable)}>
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
