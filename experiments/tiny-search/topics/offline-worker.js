// The build supplies paths and a versioned cache name. The reader owns the
// installed snapshot separately, so shell upgrades never replace Scripture.
self.oninstall = event => event.waitUntil(caches.open(name).then(cache => cache.addAll(paths)))
self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('bsb-shell-') && key !== name) await caches.delete(key)
  await clients.claim()
})())
self.onfetch = event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin || !paths.includes(url.pathname)) return
  event.respondWith(caches.match(url.pathname, { cacheName: name }).then(hit => hit || fetch(event.request)))
}
