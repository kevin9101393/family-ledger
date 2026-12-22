/* Ledger (帳) Service Worker — Offline App Shell & Web Push Reminders */

const CACHE_NAME = "fl-app-shell-v7";
const PRECACHE_URLS = [
  "/icons/hearth-maskable-192.png",
  "/icons/hearth-maskable-512.png",
  "/icons/hearth-any-192.png",
  "/icons/hearth-any-512.png",
];
const NAV_NETWORK_TIMEOUT_MS = 3000;

function extractStaticAssetsFromHtml(html) {
  const matches = html.match(/\/_next\/static\/[^\s"'<>\\)]+/g);
  if (!matches) return [];
  const unique = new Set();
  for (const raw of matches) {
    // Strip trailing punctuation if any leaked from inline JSON
    const cleaned = raw.replace(/[,;]+$/, "");
    if (cleaned.startsWith("/_next/static/")) {
      unique.add(cleaned);
    }
  }
  return Array.from(unique);
}

async function cacheAssetList(cache, assetUrls) {
  await Promise.all(
    assetUrls.map(async (assetUrl) => {
      if (typeof assetUrl !== "string" || !assetUrl.startsWith("/")) return;
      try {
        const existing =
          (await cache.match(assetUrl)) ||
          (await cache.match(assetUrl, { ignoreSearch: true }));
        if (existing) return;
        const res = await fetch(assetUrl, { credentials: "same-origin" });
        if (res && res.ok && res.type === "basic") {
          await cache.put(assetUrl, res.clone());
        }
      } catch {
        // ignore individual asset fetch failures
      }
    })
  );
}

async function cacheRootAndEmbeddedAssets(cache, response, extraAssets = []) {
  try {
    const forCache = response.clone();
    const forText = response.clone();
    await cache.put("/", forCache);
    const html = await forText.text();
    const htmlAssets = extractStaticAssetsFromHtml(html);
    const merged = Array.from(new Set([...htmlAssets, ...extraAssets]));
    await cacheAssetList(cache, merged);
  } catch {
    // ignore cache warming errors
  }
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error("Navigation network timeout"));
    }, timeoutMs);

    fetch(request, controller ? { signal: controller.signal } : undefined)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) => cache.add(url).catch(() => undefined))
        )
      )
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("fl-app-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname === "/sw.js"
  ) {
    return;
  }

  // Cache-First for immutable Next.js chunks, fonts, CSS, and icons (NEVER manifest.json so PWA icon updates apply immediately)
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/favicon.ico";

  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const isNextChunk = url.pathname.startsWith("/_next/static/");
        const cached =
          (await cache.match(request)) ||
          (isNextChunk ? await cache.match(request, { ignoreSearch: true }) : undefined);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok && response.type === "basic") {
          void cache.put(request, response.clone()).catch(() => undefined);
        }
        return response;
      })
    );
    return;
  }

  // Network-First (with timeout fallback) for page navigations:
  // Fresh deploys load immediately online, while offline / flaky networks boot from cache without hanging.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedRoot = await cache.match("/");
        try {
          const response = cachedRoot
            ? await fetchWithTimeout(request, NAV_NETWORK_TIMEOUT_MS)
            : await fetch(request);
          if (response && response.ok && !response.redirected) {
            const finalPath = new URL(response.url).pathname;
            if (finalPath === "/") {
              event.waitUntil(cacheRootAndEmbeddedAssets(cache, response.clone()));
            }
          }
          return response;
        } catch {
          const exactMatch = await cache.match(request);
          if (exactMatch) return exactMatch;
          if (cachedRoot) return cachedRoot;
          return new Response("Offline", {
            status: 503,
            statusText: "Offline",
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })()
    );
  }
});

self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "WARM_OFFLINE_CACHE") return;
  const extraAssets = Array.isArray(event.data.assets) ? event.data.assets : [];
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const rootRes = await fetch("/", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (rootRes && rootRes.ok && !rootRes.redirected) {
          const finalPath = new URL(rootRes.url).pathname;
          if (finalPath === "/") {
            await cacheRootAndEmbeddedAssets(cache, rootRes, extraAssets);
            return;
          }
        }
      } catch {
        // ignore if offline
      }
      if (extraAssets.length > 0) {
        await cacheAssetList(cache, extraAssets);
      }
    })
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {
    title: "Ledger · 帳",
    body: "You have an upcoming subscription renewal.",
    url: "/",
    tag: "fl-renewal",
  };

  try {
    const parsed = event.data.json();
    payload = { ...payload, ...parsed };
  } catch {
    payload.body = event.data.text() || payload.body;
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/hearth-any-192.png",
      badge: "/icons/hearth-any-192.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client && targetUrl) {
              return client.navigate(targetUrl);
            }
            return client;
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
