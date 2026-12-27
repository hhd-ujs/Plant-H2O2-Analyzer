/* Generated at build time. Keep all execution resources on this origin. */
const VERSION = '__BUILD_VERSION__';
const RESOURCES = __RESOURCE_MANIFEST__;
const ROOT = new URL('./', self.location.href);
const PREFIX = 'plant-h2o2-pwa:' + ROOT.pathname + ':';
const CACHE = PREFIX + VERSION;
const absolute = path => new URL(path, ROOT).href;
const allowed = new Map(RESOURCES.map(resource => [absolute(resource.path), resource]));

async function valid(response, resource) {
  if (!response || !response.ok || response.type === 'opaque') return false;
  const bytes = await response.clone().arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('') === resource.sha256;
}
async function fetchResource(resource) {
  const response = await fetch(new Request(absolute(resource.path), { cache: 'reload', credentials: 'same-origin' }));
  // A 200 login page or hosting fallback must never become an offline JS/HTML file.
  if (!await valid(response, resource)) throw new Error('Resource verification failed: ' + resource.path);
  return response;
}
async function verifyCache() {
  const cache = await caches.open(CACHE);
  for (const resource of RESOURCES) {
    if (!await valid(await cache.match(absolute(resource.path)), resource)) return false;
  }
  return true;
}
async function repairCache() {
  const cache = await caches.open(CACHE);
  for (const resource of RESOURCES) {
    const url = absolute(resource.path);
    if (!await valid(await cache.match(url), resource)) await cache.put(url, await fetchResource(resource));
  }
  return verifyCache();
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      await repairCache();
      if (!await verifyCache()) throw new Error('Incomplete cache');
    } catch (error) {
      console.warn('Offline installation failed:', error.message);
      await caches.delete(CACHE); // Roll back only this failed candidate, never the active version.
      throw error;
    }
    // Updated workers stay waiting until the user agrees to reload.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    if (!await verifyCache()) throw new Error('Incomplete cache');
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  const port = event.ports[0];
  if (event.data?.type === 'ACTIVATE_UPDATE') {
    event.waitUntil((async () => { if (await verifyCache()) await self.skipWaiting(); })());
    return;
  }
  if (!port || !['VERIFY_OFFLINE', 'REPAIR_OFFLINE'].includes(event.data?.type)) return;
  event.waitUntil((async () => {
    try {
      const ready = event.data.type === 'REPAIR_OFFLINE' ? await repairCache() : await verifyCache();
      port.postMessage({ ready, version: VERSION, resources: RESOURCES.length });
    } catch { port.postMessage({ ready: false, version: VERSION }); }
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== ROOT.origin) return;
  const shell = request.mode === 'navigate' && (url.pathname === ROOT.pathname || url.pathname === ROOT.pathname + 'index.html');
  const key = shell ? absolute('app-shell.json') : url.href;
  const resource = allowed.get(key);
  if (!resource) return; // Never cache authentication routes, API requests, blobs, or local photos.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(key);
    async function output(response) {
      if (!shell) return response;
      const payload = await response.json();
      return new Response(payload.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    if (await valid(cached, resource)) return output(cached);
    try {
      const response = await fetchResource(resource);
      await cache.put(key, response.clone());
      return output(response);
    } catch {
      return new Response('Offline resource unavailable. Reconnect and repair the offline cache.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
