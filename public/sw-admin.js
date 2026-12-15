/* CPHIA volunteer desk — installability + light offline shell */
const CACHE = 'cphia-admin-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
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
  event.waitUntil(self.registration.showNotification(notice.path === '/admin/alerts' ? 'CPHIA · Alert Center' : notice.course ? 'CPHIA · Courses' : 'CPHIA · Location checks', {
    body: notice.text, data: notice.path, tag: notice.path === '/admin/alerts' ? 'incident' : notice.course ? 'course-reminder' : 'location-check'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data === '/admin/alerts' ? '/admin/alerts' : event.notification.data === '/admin/courses' ? '/admin/courses' : event.notification.data === '/admin/floor?tab=checks' ? '/admin/floor?tab=checks' : '/admin/floor';
  event.waitUntil(self.clients.openWindow(path));
});
