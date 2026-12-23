// Shows an alert when the app is minimized. Nothing is stored here.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || "Alone Again IM", { body: d.body || "New message", tag: d.tag || "aaim", icon: "/icon-192.png", badge: "/icon-192.png" }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(c => c.length ? c[0].focus() : self.clients.openWindow("/")));
});
