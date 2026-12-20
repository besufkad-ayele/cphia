/* CPHIA Admin app — installability, offline screen and a light asset cache */
const CACHE = 'cphia-admin-v4';
// Shown instead of the browser's error page when the app is opened without a connection.
const OFFLINE = '/offline/admin.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.add(OFFLINE)).catch(() => {}).then(() => self.skipWaiting()),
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
    event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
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

self.addEventListener('push', event => {
  if (!event.data) return;
  const notice = event.data.json();
  event.waitUntil(self.registration.showNotification(notice.path === '/admin/alerts' ? 'CPHIA · Alert Center' : notice.course ? 'CPHIA · Courses' : 'CPHIA · Location checks', {
    body: notice.text, data: notice.path, tag: notice.path === '/admin/alerts' ? 'incident' : notice.course ? 'course-reminder' : 'location-check'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data === '/admin/alerts' ? '/admin/alerts' : event.notification.data === '/admin/courses' ? '/admin/courses' : event.notification.data === '/admin/floor?tab=checks' ? '/admin/floor?tab=checks' : '/admin/floor';
  event.waitUntil(self.clients.openWindow(path));
});
