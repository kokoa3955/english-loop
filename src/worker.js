const prefix = 'english-loop-shell:' + self.registration.scope + ':'
const cacheName = prefix + '__VERSION__'
const precache = /* PRECACHE */ []
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(precache)))
})
self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') self.skipWaiting()
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim()
    const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== cacheName)
    // Preserve the preceding two releases for tabs that are still open.
    await Promise.all(old.slice(0, Math.max(0, old.length - 2)).map(key => caches.delete(key)))
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const relative = request.url.slice(self.registration.scope.length)
  if (request.mode === 'navigate') {
    event.respondWith(caches.open(cacheName).then(async cache =>
      await cache.match('index.html') || fetch(request)))
  } else if (precache.includes(relative)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      await cache.match(request) || fetch(request)))
  } else if (/^assets\/.+/.test(relative)) {
    event.respondWith(fetch(request).catch(async () => {
      for (const key of await caches.keys()) {
        if (!key.startsWith(prefix)) continue
        const item = await (await caches.open(key)).match(request)
        if (item) return item
      }
      return Response.error()
    }))
  }
})
