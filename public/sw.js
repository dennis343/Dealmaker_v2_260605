// Service Worker for Web Push notifications (incoming calls).
// Kept intentionally minimal — no caching, no fetch handler — so it never
// interferes with Lovable's preview or normal page loads.

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { title: event.data ? event.data.text() : "" }; }

  const title = data.title || "📞 Eingehender Anruf";
  const options = {
    body: data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag || "inbound-call",
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200, 100, 200],
    data: {
      url: data.url || "/",
      caseId: data.caseId || null,
      callId: data.callId || null,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil((async () => {
    const allClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of allClients) {
      try {
        await client.focus();
        if ("navigate" in client) {
          await client.navigate(target);
        } else {
          client.postMessage({ type: "navigate", url: target });
        }
        return;
      } catch (_) { /* try next */ }
    }
    await self.clients.openWindow(target);
  })());
});
