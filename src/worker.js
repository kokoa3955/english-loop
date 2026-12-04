const prefix = 'english-loop-shell:' + self.registration.scope + ':'
const release = '__VERSION__'
const cacheName = prefix + release
const entryPoint = '__ENTRY__'
const precache = /* PRECACHE */ []
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const files = await Promise.all(precache.map(async path => {
      const key = new URL(path, self.registration.scope)
      const source = new URL(key)
      if (path === 'index.html') source.searchParams.set('el_release', release)
      const response = await fetch(source, { cache: 'reload' })
      if (!response.ok) throw Error('App asset unavailable: ' + path)
      if (path === 'index.html' && !(await response.clone().text()).includes(entryPoint)) {
        throw Error('App shell has not reached this release yet')
      }
      return [key, response]
    }))
    const cache = await caches.open(cacheName)
    await Promise.all(files.map(([key, response]) => cache.put(key, response)))
  })())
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
