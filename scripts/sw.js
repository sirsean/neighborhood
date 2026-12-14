// "files" contains the build's paths and integrity hashes (see offline.mjs).
const prefix = 'neighborhood-';
const key = prefix + 'v2-' + version;
const mapPath = Object.keys(files).find((path) => path.startsWith('/assets/map-'));

async function install() {
  const cache = await caches.open(key);
  const core = Object.entries(files)
    .filter(([path]) => path !== mapPath)
    .map(
      ([path, integrity]) =>
        new Request(path, {
          integrity,
          cache: path.startsWith('/assets/') ? 'default' : 'no-cache',
        }),
    );
  // addAll is atomic. Never retire the working offline version on a partial update.
  await cache.addAll(core);
  await self.skipWaiting();
}

self.addEventListener('install', (event) => event.waitUntil(install()));

async function activate() {
  const old = (await caches.keys()).filter((id) => id.startsWith(prefix) && id !== key);
  // An unchanged map is still usable after a deployment, even on an offline reload.
  if (mapPath) {
    const map = await caches.match(mapPath);
    if (map) {
      const cache = await caches.open(key);
      await cache.put(mapPath, map).catch(() => {});
    }
  }

  // One-time migration: the original cache-first worker already served stale
  // HTML on the refresh that discovered this worker. Leave background tabs alone.
  let legacyTab;
  if (old.some((id) => !id.startsWith(prefix + 'v2-'))) {
    const windows = await self.clients.matchAll({ type: 'window' });
    legacyTab = windows.find(
      (client) =>
        client.focused &&
        client.visibilityState === 'visible' &&
        new URL(client.url).pathname === '/',
    );
  }
  await self.clients.claim();
  await Promise.all(old.map((id) => caches.delete(id)));
  // The new navigation may need to wait for activation to finish.
  if (legacyTab) void legacyTab.navigate(legacyTab.url).catch(() => {});
}

self.addEventListener('activate', (event) => event.waitUntil(activate()));

self.addEventListener('message', (event) => {
  if (event.data !== 'save-map' || !mapPath) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      if (!(await cache.match(mapPath))) {
        await cache
          .add(new Request(mapPath, { integrity: files[mapPath], cache: 'force-cache' }))
          .catch(() => {});
      }
    })(),
  );
});

// The document can point to newer bundles than this worker knows about.
// Keep the verified offline snapshot intact until its replacement installs.
async function freshOrOffline(request, path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(request, { cache: 'no-cache', signal: controller.signal });
    if (response.ok) return response;
    return (await caches.match(path, { cacheName: key })) || response;
  } catch (error) {
    const fallback = await caches.match(path, { cacheName: key });
    if (fallback) return fallback;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function immutableAsset(request, path) {
  const cache = await caches.open(key);
  const hit = await cache.match(path);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(path, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin) return;
  const path = pathname === '/index.html' ? '/' : pathname;
  if (!Object.prototype.hasOwnProperty.call(files, path)) return;
  event.respondWith(
    path.startsWith('/assets/') ? immutableAsset(request, path) : freshOrOffline(request, path),
  );
});
