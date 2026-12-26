// Bản Service Worker tự huỷ để dọn cache và gỡ đăng ký trên máy đang giữ bản v1 cũ.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) =>
        Promise.all(
          clients.map((client) => ('navigate' in client ? client.navigate(client.url) : undefined))
        )
      )
  );
});
