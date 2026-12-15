/* CPHIA volunteer portal — installability + light offline shell */
const CACHE = 'cphia-portal-v2';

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
  if (request.method !== 'GET' || new URL(request.url).pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        if (response.ok && new URL(request.url).origin === self.location.origin) {
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      })
      .catch(() => caches.open(CACHE).then(cache => cache.match(request)).then(cached => cached || Response.error())),
  );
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
