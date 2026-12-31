const STATIC_CACHE_NAME = "velocanvas-v5-static";
const MEDIA_CACHE_NAME = "velocanvas-v4-media";
const ACTIVE_CACHES = new Set([STATIC_CACHE_NAME, MEDIA_CACHE_NAME]);
const MAX_STATIC_ENTRIES = 120;
const MAX_MEDIA_ENTRIES = 60;

// Guaranteed non-HTML shell assets (must succeed during install)
const CORE_ASSETS = [
  "/manifest.json",
  "/m/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg",
];

// Best-effort offline fallback, WASM, PDF worker, and sandbox runner assets
const OPTIONAL_PRECACHE_ASSETS = [
  "/m/offline",
  "/wasm/canvas_core.js",
  "/wasm/canvas_core_bg.wasm",
  "/pdfjs/pdf.worker.min.mjs",
  "/sandbox/code-runner.html",
];

const IMMUTABLE_PREFIXES = [
  "/_next/static/",
  "/wasm/",
  "/pdfjs/",
  "/icons/",
  "/sandbox/",
];

const SENSITIVE_QUERY_PARAMS = ["token", "share", "ticket", "pass", "code"];
const MEDIA_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".avif"];
const STATIC_ASSET_EXTENSIONS = [
  ".json",
  ".webmanifest",
  ".css",
  ".js",
  ".mjs",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".txt",
  ".xml",
];

function isSensitiveRequest(url) {
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws")) {
    return true;
  }
  if (url.pathname === "/m/share-target") {
    return true;
  }
  for (const param of SENSITIVE_QUERY_PARAMS) {
    if (url.searchParams.has(param)) {
      return true;
    }
  }
  return false;
}

function isNextDataOrRscRequest(req, url) {
  if (url.pathname.startsWith("/_next/data/")) return true;
  if (url.pathname === "/sw.js") return true;
  if (url.searchParams.has("_rsc")) return true;
  return (
    req.headers.has("RSC") ||
    req.headers.has("Next-Router-Prefetch") ||
    req.headers.has("Next-Router-State-Tree") ||
    req.headers.has("Next-Router-Segment-Prefetch") ||
    req.headers.has("Next-Action")
  );
}

function isImmutableAsset(url) {
  return IMMUTABLE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function isMediaAsset(url) {
  if (url.pathname.startsWith("/icons/")) return false;
  const lower = url.pathname.toLowerCase();
  return MEDIA_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isCacheableStaticAsset(url) {
  const lower = url.pathname.toLowerCase();
  return STATIC_ASSET_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function stripQueryKey(url) {
  return `${url.origin}${url.pathname}`;
}

function isCacheableStaticResponse(res) {
  if (!res || res.status !== 200 || res.type !== "basic" || res.redirected) {
    return false;
  }
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (
    ct.includes("text/html") ||
    ct.includes("text/x-component") ||
    ct.includes("text/event-stream")
  ) {
    return false;
  }
  const cc = (res.headers.get("cache-control") || "").toLowerCase();
  if (cc.includes("no-store")) {
    return false;
  }
  return true;
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const overflow = keys.length - maxEntries;
  for (let i = 0; i < overflow; i += 1) {
    await cache.delete(keys[i]);
  }
}

async function putBounded(cacheName, key, response, maxEntries) {
  const cache = await caches.open(cacheName);
  // Delete first so re-inserted entries move to the tail (LRU order)
  await cache.delete(key);
  await cache.put(key, response);
  await trimCache(cache, maxEntries);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE_NAME);
      await cache.addAll(CORE_ASSETS).catch(() => {
        // Keep install resilient in offline/dev sandboxes
      });
      await Promise.allSettled(
        OPTIONAL_PRECACHE_ASSETS.map(async (path) => {
          const res = await fetch(path, { credentials: "same-origin" });
          if (res && res.status === 200 && res.type === "basic") {
            await cache.put(path, res);
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !ACTIVE_CACHES.has(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isSensitiveRequest(url)) return;
  // Never intercept or cache Next.js App Router RSC/prefetch/data requests or sw.js itself.
  if (isNextDataOrRscRequest(req, url)) return;

  const cacheKey = stripQueryKey(url);

  // Never cache dynamic nonced HTML navigations: network-first, falling back ONLY to /m/offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() =>
        caches.open(STATIC_CACHE_NAME).then(async (cache) => {
          const offlineFallback = await cache.match("/m/offline");
          if (offlineFallback) return offlineFallback;
          return new Response("Offline", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }),
      ),
    );
    return;
  }

  // Immutable cache-first for /_next/static/*, /wasm/*, /pdfjs/*, /icons/*, /sandbox/*
  if (isImmutableAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
        const res = await fetch(req);
        if (isCacheableStaticResponse(res)) {
          const copy = res.clone();
          event.waitUntil(putBounded(STATIC_CACHE_NAME, cacheKey, copy, MAX_STATIC_ENTRIES));
        }
        return res;
      }),
    );
    return;
  }

  // Quota-capped cache-first/SWR for user media assets
  if (isMediaAsset(url)) {
    event.respondWith(
      caches.open(MEDIA_CACHE_NAME).then((cache) =>
        cache.match(cacheKey).then((cached) => {
          const networkFetch = fetch(req)
            .then((res) => {
              if (isCacheableStaticResponse(res)) {
                const copy = res.clone();
                event.waitUntil(putBounded(MEDIA_CACHE_NAME, cacheKey, copy, MAX_MEDIA_ENTRIES));
              }
              return res;
            })
            .catch(() => cached);
          return cached || networkFetch;
        }),
      ),
    );
    return;
  }

  // Stale-while-revalidate strictly for explicit static asset extensions (manifests, fonts, etc.)
  if (!isCacheableStaticAsset(url)) return;

  event.respondWith(
    caches.open(STATIC_CACHE_NAME).then((cache) =>
      cache.match(cacheKey).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (isCacheableStaticResponse(res)) {
              const copy = res.clone();
              event.waitUntil(putBounded(STATIC_CACHE_NAME, cacheKey, copy, MAX_STATIC_ENTRIES));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      }),
    ),
  );
});
