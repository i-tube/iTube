// The build injects a version and an exact list of public files.
const files = __FILES__;
const prefix = "itube-shell-";
const name = prefix + "__VERSION__";
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name);
      await cache.addAll(
        files.map(
          (path) => new Request(path, { cache: "reload", credentials: "omit" }),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Keep the preceding release's lazy bundles for any open players.
      const older = (await caches.keys()).filter(
        (key) => key.startsWith(prefix) && key !== name,
      );
      await Promise.all(older.slice(0, -1).map((key) => caches.delete(key)));
      await self.clients.claim();
      await self.registration.navigationPreload?.enable().catch(() => {});
    })(),
  );
});

async function navigate(event) {
  const cached = caches.open(name).then((c) => c.match("/"));
  const online = (async () => {
    const response =
      (await event.preloadResponse) ||
      (await fetch(event.request, { cache: "no-cache" }));
    if (
      !response.ok ||
      response.redirected ||
      !response.headers.get("content-type")?.startsWith("text/html")
    )
      throw Error();
    return response;
  })();
  // Prefer fresh entry HTML, but don't wait on an unreliable network.
  try {
    return await Promise.race([
      online,
      new Promise((resolve) => setTimeout(resolve, 750)).then(
        async () => (await cached) || online,
      ),
    ]);
  } catch {
    return (await cached) || Response.error();
  }
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin || url.search) return;
  if (url.pathname === "/" && request.mode === "navigate") {
    event.respondWith(navigate(event));
    return;
  }
  if (files.includes(url.pathname)) {
    event.respondWith(
      caches
        .open(name)
        .then((cache) => cache.match(request))
        .then((hit) => hit || fetch(request)),
    );
  } else if (/^\/assets\/[\w-]+-[\w-]{8,}\.(js|css)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request)),
    );
  }
});
