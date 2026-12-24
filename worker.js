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

// Cache only public thumbnails. Never persist requests to the relay,
// signed media, or opaque responses (which can include error pages).
const images = "itube-public-images";
let writes = Promise.resolve();
const imagesInFlight = new Map();
async function thumbnail(request) {
  const cache = await caches.open(images).catch(() => null);
  const old = await cache?.match(request).catch(() => null);
  if (old && Date.now() - Number(old.headers.get("x-itube-at")) < 86400000)
    return old;
  try {
    const response = await fetch(request.url, {
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.startsWith("image/")
    )
      return response;
    if (
      cache &&
      !/private|no-store/i.test(response.headers.get("cache-control") || "")
    ) {
      const copy = response.clone();
      writes = writes
        .then(async () => {
          const body = await copy.blob();
          if (body.size > 1048576) return;
          await cache.put(
            request,
            new Response(body, {
              headers: {
                "Content-Type": body.type,
                "x-itube-at": String(Date.now()),
              },
            }),
          );
          const keys = await cache.keys();
          for (const key of keys.slice(0, Math.max(0, keys.length - 96)))
            await cache.delete(key);
        })
        .catch(() => {});
    }
    return response;
  } catch {
    return (
      old ||
      fetch(request.url, {
        mode: "no-cors",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      })
    );
  }
}
self.addEventListener("fetch", (event) => {
  const r = event.request;
  if (
    r.method !== "GET" ||
    r.destination !== "image" ||
    !/^https:\/\/i\.ytimg\.com\/(vi|vi_webp)\/[\w-]{11}\/[\w-]+\.(jpg|webp)$/.test(
      r.url,
    )
  )
    return;
  // Only public, credential-free CDN fetches. Keep the original body
  // untouched until all concurrent image elements have their own stream.
  let pending = imagesInFlight.get(r.url);
  if (!pending) {
    pending = thumbnail(r).finally(() => imagesInFlight.delete(r.url));
    imagesInFlight.set(r.url, pending);
  }
  const result = pending.then((response) => response.clone());
  event.respondWith(result);
  event.waitUntil(
    result.then(
      () => writes,
      () => {},
    ),
  );
});
