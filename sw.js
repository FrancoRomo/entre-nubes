const CACHE = "entre-nubes-v28";
const scope = self.registration.scope;
const shell = new URL("index.html", scope).href;
const assets = [
  "index.html",
  "styles.css?v=28",
  "app.js?v=28",
  "manifest.webmanifest?v=26",
  "icon-180.png?v=24",
  "icon-192.png?v=24",
  "icon-512.png?v=24",
].map(path => new URL(path, scope).href);

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(assets)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith("entre-nubes-") && key !== CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  const entry = new URL(scope);
  const index = new URL(shell);
  const navigation = event.request.mode === "navigate" && url.origin === entry.origin
    && (url.pathname === entry.pathname || url.pathname === index.pathname);
  if (!navigation && !assets.includes(url.href)) return;

  const fallback = navigation ? shell : url.href;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(fallback)) ?? Response.error();
  }));
});

self.addEventListener("push", event => {
  const reminder = event.data?.json();
  if (!reminder) return;
  event.waitUntil(self.registration.showNotification(reminder.title, {
    body: reminder.body,
    tag: reminder.tag,
    icon: new URL("icon-192.png?v=24", scope).href,
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const app = windows.find(window => window.url.startsWith(scope));
    return app ? app.focus() : self.clients.openWindow(scope);
  })());
});
