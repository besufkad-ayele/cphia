/* COP 32 Admin and COP 32 Leads apps — installability, offline screens and a light asset cache */
const CACHE = 'cphia-admin-v6';
// Shown instead of the browser's error page when the app is opened without a connection.
const OFFLINE = '/offline/admin.html';
const OFFLINE_LEADS = '/offline/leads.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([OFFLINE, OFFLINE_LEADS])).catch(() => {}).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('cphia-admin-v') && key !== CACHE).map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  // Pages always come from the network (they hold the signed-in person's data); only when
  // there is no connection does the app show its own offline screen.
  if (request.mode === 'navigate' && request.method === 'GET' && url.origin === self.location.origin &&
      (url.pathname === '/admin' || url.pathname.startsWith('/admin/') || url.pathname === '/leadership')) {
    const page = url.pathname === '/leadership' ? OFFLINE_LEADS : OFFLINE;
    event.respondWith(fetch(request).catch(async () => (await caches.match(page)) || Response.error()));
    return;
  }
  // Only public build assets belong in a device-wide cache. Pages and
  // server component responses can include the previous user's data.
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.pathname.startsWith('/_next/static/') ||
      !['script', 'style', 'font', 'image'].includes(request.destination)) return;
  event.respondWith((async () => {
    let response;
    try {
      response = await fetch(request);
    } catch {
      return (await (await caches.open(CACHE)).match(request)) || Response.error();
    }
    if (response.status === 200 && !response.redirected &&
        !/private|no-store/i.test(response.headers.get('cache-control') || '')) {
      try {
        await (await caches.open(CACHE)).put(request, response.clone());
      } catch {
        // A full cache must not prevent the asset from loading.
      }
    }
    return response;
  })());
});

const destinations = new Set([
  '/admin/alerts',
  '/admin/courses',
  '/admin/floor?tab=checks',
  '/admin/floor?tab=map',
  '/leadership',
  '/leadership?tab=map',
  '/leadership?tab=checks',
  '/leadership?view=alerts',
  '/leadership?view=messages',
  '/leadership?view=courses',
]);
self.addEventListener('push', event => {
  if (!event.data) return;
  const notice = event.data.json();
  const path = destinations.has(notice.path) ? notice.path : '/admin/floor';
  const alert = path.endsWith('/alerts') || path.endsWith('view=alerts');
  const message = path.endsWith('view=messages');
  const title = alert ? 'Alert Center' : message ? 'Messages' : notice.course ? 'Courses' : 'Location checks';
  event.waitUntil(self.registration.showNotification('COP 32 · ' + title, {
    body: notice.text, data: path, tag: alert ? 'incident' : message ? 'messages' : notice.course ? 'course-reminder' : 'location-check'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data;
  event.waitUntil(self.clients.openWindow(destinations.has(path) ? path : '/admin/floor'));
});
