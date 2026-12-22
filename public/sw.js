/* Family Ledger Service Worker — Offline App Shell & Web Push Reminders */

const CACHE_NAME = "fl-app-shell-v1";
const PRECACHE_URLS = ["/manifest.json", "/icons/icon-192.png", "/icons/icon-512.png"];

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

  // Cache-First for immutable Next.js chunks, icons, and manifest
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.json" ||
    url.pathname === "/favicon.ico";

  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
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

  // Network-First with Cache Fallback for page navigations (keeps deploys fresh online, boots offline)
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const response = await fetch(request);
          if (response && response.ok && !response.redirected) {
            const finalPath = new URL(response.url).pathname;
            if (finalPath === "/") {
              void cache.put("/", response.clone()).catch(() => undefined);
            }
          }
          return response;
        } catch {
          const exactMatch = await cache.match(request);
          if (exactMatch) return exactMatch;
          const rootMatch = await cache.match("/");
          if (rootMatch) return rootMatch;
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
  const assets = Array.isArray(event.data.assets) ? event.data.assets : [];
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const rootRes = await fetch("/", { credentials: "same-origin" });
        if (rootRes && rootRes.ok && !rootRes.redirected) {
          const finalPath = new URL(rootRes.url).pathname;
          if (finalPath === "/") {
            await cache.put("/", rootRes.clone());
          }
        }
      } catch {
        // ignore if offline
      }
      await Promise.all(
        assets.map(async (assetUrl) => {
          if (typeof assetUrl !== "string") return;
          try {
            const existing = await cache.match(assetUrl);
            if (existing) return;
            const res = await fetch(assetUrl, { credentials: "same-origin" });
            if (res && res.ok && res.type === "basic") {
              await cache.put(assetUrl, res.clone());
            }
          } catch {
            // ignore individual asset errors
          }
        })
      );
    })
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {
    title: "Family Ledger",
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
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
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
