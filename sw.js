// Shows expense alerts. It deliberately does not cache or intercept pages, so the app always loads the newest version.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || "FORCED Ledger", {
    body: d.body || "Something changed in the ledger.", tag: d.tag, renotify: !!d.tag, icon: "/icons/icon-192.png",
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open[0]) { open[0].postMessage("expenses"); return open[0].focus(); }
    return self.clients.openWindow("/#expenses");
  })());
});
