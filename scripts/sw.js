// A new worker takes over after the previous tabs close. Keep a complete shell
// and its matching lookup data together, even when optional artwork fails.
const prefix = 'neighborhood-';
const key = prefix + version;
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      const requests = Object.entries(files).map(
        ([path, integrity]) => new Request(path, { integrity }),
      );
      const optional = (request) => new URL(request.url).pathname.startsWith('/assets/map-');
      await cache.addAll(requests.filter((request) => !optional(request)));
    })(),
  ),
);
self.addEventListener('message', (event) => {
  if (event.data !== 'save-map') return;
  event.waitUntil(
    (async () => {
      const path = Object.keys(files).find((path) => path.startsWith('/assets/map-'));
      if (!path) return;
      const cache = await caches.open(key);
      if (!(await cache.match(path))) {
        await cache
          .add(new Request(path, { integrity: files[path], cache: 'force-cache' }))
          .catch(() => {});
      }
    })(),
  );
});
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const id of await caches.keys()) {
        if (id.startsWith(prefix) && id !== key) await caches.delete(id);
      }
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== location.origin ||
    !Object.prototype.hasOwnProperty.call(files, url.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(key);
      const hit = await cache.match(url.pathname);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok) await cache.put(url.pathname, response.clone()).catch(() => {});
      return response;
    })(),
  );
});
