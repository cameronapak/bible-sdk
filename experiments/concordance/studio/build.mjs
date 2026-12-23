import { build } from 'vite'
import { copyFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { buildLibrary } from '../../../scripts/build-bsb-library.mjs'

const dir = 'experiments/concordance/.blood/studio'
const input = 'experiments/concordance/studio/index.html'
const catalog = buildLibrary(JSON.parse(readFileSync(process.argv[2], 'utf8')), dir)
const { output } = await build({ configFile: false, publicDir: false, define: { INITIAL_CATALOG: JSON.stringify(catalog) },
  build: { outDir: dir, emptyOutDir: false, rolldownOptions: { input } }, worker: { format: 'es' } })
renameSync(`${dir}/${input}`, `${dir}/index.html`)
if (process.argv[3]) copyFileSync(process.argv[3], `${dir}/reader.wasm`)
const assets = output.filter(file => file.fileName.startsWith('assets/')).map(file => `/${file.fileName}`)
const version = createHash('sha256').update(readFileSync(`${dir}/index.html`)).update(assets.join()).digest('hex')
writeFileSync(`${dir}/sw.js`, `
const name = 'studio-${version}'
const paths = ${JSON.stringify(['/', ...assets])}
self.oninstall = event => event.waitUntil(caches.open(name).then(cache => cache.addAll(paths)))
self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('studio-') && key !== name) await caches.delete(key)
  await clients.claim()
})())
self.onfetch = event => {
  const url = new URL(event.request.url)
  if (url.origin === location.origin && paths.includes(url.pathname)) {
    event.respondWith(caches.open(name).then(cache => cache.match(url.pathname)))
  }
}`)
