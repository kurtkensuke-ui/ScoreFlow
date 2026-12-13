// Only the versioned practice shell is cached. Never intercept user data or live AI.
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      for (let i = 0; i < files.length; i += 12) {
        await cache.addAll(
          files
            .slice(i, i + 12)
            .map(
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
        if (k.startsWith("sf-") && k !== key) await caches.delete(k);
      }
      await self.clients.claim();
    })(),
  ),
);
const shell = new Set(files);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const u = new URL(req.url);
  if (
    req.method !== "GET" ||
    u.origin !== location.origin ||
    req.headers.has("range")
  )
    return;
  const path = u.pathname === "/index.html" ? "/" : u.pathname;
  if (!shell.has(path)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(key);
      const hit = await cache.match(path);
      if (hit) return hit;
      const res = await fetch(path, { cache: "reload" });
      if (res.ok && !res.redirected)
        await cache.put(path, res.clone()).catch(() => {});
      return res;
    })(),
  );
});
