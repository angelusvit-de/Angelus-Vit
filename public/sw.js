// Angelus Vit – Service Worker
// Empfängt Push-Nachrichten, auch wenn die App geschlossen ist.

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Angelus Vit', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Angelus Vit';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: data.url || '/' },
    requireInteraction: true,
    // Eigenes Muster statt kurzem Standard-Summen (Android). Einen eigenen
    // Ton erlauben Web-Mitteilungen nicht – iPhone und Android nutzen den
    // Ton des Systems. Ist die App offen, spielt sie selbst einen Warnton.
    vibrate: [500, 200, 500, 200, 900],
    tag: 'rueckruf',
    renotify: true,
    silent: false
  };

  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    // Offene App benachrichtigen: dort ertönt der Warnton
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(liste => {
      liste.forEach(c => c.postMessage({ type: 'rueckruf-push' }));
    })
  ]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if ('focus' in client) {
          // App läuft bereits: in den Vordergrund holen und die Warnung melden,
          // damit die Abfrage auch ohne Neuladen erscheint.
          client.postMessage({ type: 'rueckruf-warnung', url: targetUrl });
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
