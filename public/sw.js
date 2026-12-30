// Shows an alert when the app is minimized. Nothing is stored here.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
// The number on the app's icon. Each alert says how many messages are waiting, so one that got lost can't throw it off.
// If it doesn't say, count one more. The app sets it straight when it's opened.
let turn = Promise.resolve();
const count = d => turn = turn.then(async () => {
  const c = await caches.open("badge"), was = await c.match("/badge"), at = await c.match("/badgeat"), n = d.u > 0 ? d.u : (was && parseInt(await was.text()) || 0) + 1;
  if (d.at) { if (at && +(await at.text()) > d.at) return; await c.put("/badgeat", new Response(String(d.at))); }
  await c.put("/badge", new Response(String(n))); if (self.navigator.setAppBadge) await self.navigator.setAppBadge(n);
}).catch(() => {});
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch {}
  if (d.n) e.waitUntil(count(d));
  e.waitUntil(self.registration.showNotification(d.title || "Alone Again IM", { body: d.body || "New message", tag: d.tag || "aaim", data: { im: d.im || "" }, icon: "/icon-192.png", badge: "/badge-96.png" }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const im = e.notification.data && e.notification.data.im;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(c => { if (!c.length) return self.clients.openWindow(im ? "/?im=" + encodeURIComponent(im) : "/?chat"); c[0].postMessage(im ? { im } : "chat"); return c[0].focus(); }));
});
