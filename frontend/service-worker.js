// Only the versioned practice shell is cached. Never intercept user data or live AI.
const root = new URL(self.registration.scope).pathname;
const prefix = root === "/" ? "sf-" : "sf-" + root + ":";
const cacheName = prefix + key.slice(3);
const paths = files.map((file) => root + file.slice(1));
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      for (let i = 0; i < paths.length; i += 12) {
        await cache.addAll(
          paths.slice(i, i + 12).map(
            (path) =>
              new Request(path, {
                cache: "reload",
                credentials: "same-origin",
              }),
          ),
        );
      }
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) {
        if (
          k.startsWith(prefix) &&
          /^[0-9a-f]{15}$/.test(k.slice(prefix.length)) &&
          k !== cacheName
        )
          await caches.delete(k);
      }
      await self.clients.claim();
    })(),
  ),
);
const shell = new Set(paths);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const u = new URL(req.url);
  if (
    req.method !== "GET" ||
    u.origin !== location.origin ||
    req.headers.has("range")
  )
    return;
  const path = u.pathname === root + "index.html" ? root : u.pathname;
  if (!shell.has(path)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const hit = await cache.match(path);
      if (hit) return hit;
      const res = await fetch(path, { cache: "reload" });
      if (res.ok && !res.redirected)
        await cache.put(path, res.clone()).catch(() => {});
      return res;
    })(),
  );
});
