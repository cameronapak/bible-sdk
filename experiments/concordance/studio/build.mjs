import { build } from 'vite'
import { copyFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { buildLibrary } from '../../../scripts/build-bsb-library.mjs'

const base = '/offline/'
const dir = 'dist-site/offline'
const source = 'experiments/concordance/studio'
const input = `${source}/index.html`
const catalog = buildLibrary(JSON.parse(gunzipSync(readFileSync(`${source}/bsb.json.gz`))), dir)
const { output } = await build({ base, configFile: false, publicDir: false, define: { INITIAL_CATALOG: JSON.stringify(catalog) },
  build: { outDir: dir, emptyOutDir: false, rolldownOptions: { input } }, worker: { format: 'es' } })
renameSync(`${dir}/${input}`, `${dir}/index.html`)
for (const file of ['reader.wasm', 'BLOOD-LICENSE.txt']) copyFileSync(`${source}/${file}`, `${dir}/${file}`)
const assets = output.filter(file => file.fileName.startsWith('assets/')).map(file => base + file.fileName)
const version = createHash('sha256').update(readFileSync(`${dir}/index.html`)).update(assets.join()).digest('hex')
writeFileSync(`${dir}/sw.js`, `
const name = 'bible-sdk-offline-${version}'
const paths = ${JSON.stringify([base, ...assets])}
self.oninstall = event => event.waitUntil(caches.open(name).then(cache => cache.addAll(paths)))
self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('bible-sdk-offline-') && key !== name) await caches.delete(key)
  await clients.claim()
})())
self.onfetch = event => {
  const url = new URL(event.request.url)
  if (event.request.method === 'GET' && url.origin === location.origin && paths.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName: name }).then(hit => hit || fetch(event.request)))
  }
}`)
