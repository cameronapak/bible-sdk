const cache = 'concordance-shell-v1'
const files = ['./', 'index.html', 'app.js', 'worker.js', 'search.wasm', 'catalog.json']
self.addEventListener('install', event => event.waitUntil((async () => {
  const shell = await caches.open(cache)
  await shell.addAll(files)
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  if (files.some(file => new URL(file, self.registration.scope).href === event.request.url)) {
    event.respondWith(caches.open(cache).then(shell => shell.match(event.request)).then(hit => hit || fetch(event.request)))
  }
})
