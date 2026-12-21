import type { Metadata, Viewport } from 'next';

// The two installable apps. Captains and supervisors use the Admin app: its scope is "/",
// so /leadership stays inside it.
const apps = {
  portal: { name: 'COP 32 Volunteer', file: 'volunteer', color: '#186059', manifest: '/manifests/portal.webmanifest' },
  admin: { name: 'COP 32 Admin', file: 'admin', color: '#111827', manifest: '/manifests/admin.webmanifest' },
} as const;

export type InstallableApp = keyof typeof apps;

/** Name, icons and home-screen settings for an app's pages (merge with the page's own title). */
export function appMetadata(app: InstallableApp): Metadata {
  const { name, file, manifest } = apps[app];
  return {
    applicationName: name,
    manifest,
    appleWebApp: {
      capable: true,
      title: name,
      // A solid bar: content starts below it, so nothing hides under the notch.
      statusBarStyle: 'black',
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
