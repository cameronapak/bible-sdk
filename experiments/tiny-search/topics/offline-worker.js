// A ZIP needs the workbook and model embedded in its reader. Recheck on
// navigation: an explicit replacement can change the selection without a SW update.
const home = paths[0]
async function installedShell(shells) {
  const library = { cacheName: 'bsb-library-v1' }
  const saved = await caches.match(home + 'installed-bible-v2', library) ?? await caches.match(home + 'installed-bible', library)
  if (saved?.headers.get('X-Source') !== 'stream') return name
  const pinned = saved.headers.get('X-Reader')
  // The ZIP binds the weights, not the vocabulary. Its hash cannot supersede a reader pin.
  if (pinned === reader) return name
  // Pre-migration installs have no reader ID. Preserve their original shell
  // (CacheStorage lists oldest first), even through several skipped releases.
  for (const key of shells) {
    if (key === name || (pinned && !key.startsWith(`bsb-shell-${pinned}-`))) continue
    if (await caches.match(home, { cacheName: key })) return key
  }
  return name
}
async function shells() {
  return (await caches.keys()).filter(key => key.startsWith('bsb-shell-'))
}
self.oninstall = event => event.waitUntil(caches.open(name).then(async cache => {
  // The HTTP cache can still hold the previous reader at the same URL.
  await cache.addAll(paths.map((path, i) => new Request(location.origin + path, { cache: 'reload', integrity: integrity[i] })))
  await cache.put(home + 'shell.json', Response.json(paths))
}))
self.onactivate = event => event.waitUntil((async () => {
  const keys = await shells()
  const keep = await installedShell(keys)
  for (const key of keys) if (key !== keep && key !== name) await caches.delete(key)
  await clients.claim()
})())
self.onfetch = event => {
  const url = new URL(event.request.url)
  const path = url.pathname
  if (event.request.method !== 'GET' || url.origin !== location.origin || !path.startsWith(home)) return
  if (!paths.includes(path) && !path.startsWith(home + 'assets/') && !/^[a-f0-9]{64}\.gz$/.test(path.slice(home.length))) return
  event.respondWith((async () => {
    const keys = await shells()
    let cacheName = name
    if (path === home && url.searchParams.get('upgrade') !== '1') cacheName = await installedShell(keys)
    // Older shells have unqualified links. New previews request their own runtime and notices.
    if (['tiny.wasm', 'POTION.txt', 'BLOOD-LICENSE.txt', 'THIRD_PARTY_NOTICES.md'].includes(path.slice(home.length))) {
      const requested = url.searchParams.get('reader')
      if (requested !== reader) {
        cacheName = requested ? keys.find(key => key.startsWith(`bsb-shell-${requested}-`)) : await installedShell(keys)
        if (!cacheName) return Response.error()
      }
      return await caches.match(path, { cacheName }) ?? Response.error()
    }
    const hit = await caches.match(path, { cacheName })
    if (hit) return hit
    // Content-addressed assets of a retained reader are not in the latest path list.
    for (const key of keys) {
      const asset = await caches.match(path, { cacheName: key })
      if (asset) return asset
    }
    return fetch(event.request)
  })())
}
