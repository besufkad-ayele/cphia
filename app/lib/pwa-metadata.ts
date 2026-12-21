import type { Metadata, Viewport } from 'next';

// Three installable apps, one per level of the chain of command:
// volunteers (white icon), supervisors and zone captains (gold), admins and super admins (green).
const apps = {
  portal: { name: 'COP 32 Volunteer', file: 'volunteer', color: '#ffffff', bar: 'default', manifest: '/manifests/portal.webmanifest' },
  leads: { name: 'COP 32 Leads', file: 'leads', color: '#c8a24a', bar: 'black', manifest: '/manifests/leads.webmanifest' },
  admin: { name: 'COP 32 Admin', file: 'admin', color: '#1a5e3a', bar: 'black', manifest: '/manifests/admin.webmanifest' },
} as const;

export type InstallableApp = keyof typeof apps;

/** Name, icons and home-screen settings for an app's pages (merge with the page's own title). */
export function appMetadata(app: InstallableApp): Metadata {
  const { name, file, manifest, bar } = apps[app];
  return {
    applicationName: name,
    manifest,
    appleWebApp: {
      capable: true,
      title: name,
      // A solid bar (light for the white Volunteer app): content starts below it, so nothing hides under the notch.
      statusBarStyle: bar,
    },
    icons: {
      // the browser tab shows the Ethiopia mark; the installed app keeps its own icon below and in the manifest
      icon: [
        { url: '/icons/portal-192.png', sizes: '192x192', type: 'image/png' },
        { url: '/icons/portal-512.png', sizes: '512x512', type: 'image/png' },
      ],
      apple: [{ url: `/app-icons/${file}-180.png`, sizes: '180x180', type: 'image/png' }],
    },
    formatDetection: { telephone: false },
  };
}

/** Status bar colour per app; "cover" lets the layout use the safe areas around the notch and home bar. */
export function appViewport(app: InstallableApp): Viewport {
  return {
    themeColor: apps[app].color,
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
  };
}
