/* CPHIA volunteer portal — installability + light offline shell */
const CACHE = 'cphia-portal-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('cphia-portal-v') && key !== CACHE).map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  // Only public build assets belong in a device-wide cache. Pages and
  // server component responses can include the previous user's data.
  const url = new URL(request.url);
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
  event.waitUntil(self.registration.showNotification(notice.course ? 'CPHIA · Courses' : 'CPHIA · Location checks', {
    body: notice.text, data: notice.path, tag: notice.course ? 'course-reminder' : 'location-check'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data === '/portal/courses' ? '/portal/courses' : event.notification.data === '/admin/floor' ? '/admin/floor' : '/portal';
  event.waitUntil(self.clients.openWindow(path));
});
