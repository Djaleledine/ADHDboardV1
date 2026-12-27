const CACHE_NAME = "velocanvas-v2-static";
const MAX_STATIC_ENTRIES = 80;
const CORE_ASSETS = [
  "/",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg",
];
const SENSITIVE_QUERY_PARAMS = ["token", "share", "ticket", "pass", "code"];

function isSensitiveRequest(url) {
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws")) {
    return true;
  }
  for (const param of SENSITIVE_QUERY_PARAMS) {
    if (url.searchParams.has(param)) {
      return true;
    }
  }
  return false;
}

function stripQueryKey(url) {
  return `${url.origin}${url.pathname}`;
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const overflow = keys.length - maxEntries;
  for (let i = 0; i < overflow; i += 1) {
    await cache.delete(keys[i]);
  }
}

async function putBounded(cacheName, key, response) {
  const cache = await caches.open(cacheName);
  // Delete first so re-inserted entries move to the tail (LRU order)
  await cache.delete(key);
  await cache.put(key, response);
  await trimCache(cache, MAX_STATIC_ENTRIES);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isSensitiveRequest(url)) return;

  const cacheKey = stripQueryKey(url);

  // Network-first for HTML navigations so live rooms stay fresh, falling back to cache offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            event.waitUntil(putBounded(CACHE_NAME, cacheKey, copy));
          }
          return res;
        })
        .catch(() =>
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.match(cacheKey).then((hit) => hit || cache.match("/")))
        )
    );
    return;
  }

  // Stale-while-revalidate for static assets (JS, CSS, WASM, PDF worker, icons)
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(cacheKey).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200 && res.type === "basic") {
              const copy = res.clone();
              event.waitUntil(putBounded(CACHE_NAME, cacheKey, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});
