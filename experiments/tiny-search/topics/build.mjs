import { appendFileSync, copyFileSync, cpSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { publisherText, serialize } from './portable.mjs'
import { build } from 'vite'
import { generate } from './generate.mjs'
import { readerId, releaseId } from './digest.mjs'

const site = process.argv[2] === '--site'
const base = site ? '/portable-search/' : '/'
const data = 'experiments/tiny-search/topics/site-data'
const [source, wasm, dir, modelDir, bible] = site
  ? [null, `${data}/tiny.wasm`, `dist-site${base.slice(0, -1)}`, data]
  : process.argv.slice(2)
const input = 'experiments/tiny-search/topics/index.html'
if (site) cpSync(data, dir, { recursive: true })
const manifest = site ? JSON.parse(readFileSync(`${dir}/topics.json`))
  : generate(modelDir ? source : readFileSync(source, 'utf8'), dir, modelDir)
const modelBytes = modelDir ? manifest.model.vocabulary.bytes + manifest.model.weights.bytes : 0
const sourceBytes = bible ? statSync(source).size + statSync(bible).size + modelBytes : 0
if (modelDir && !site) copyFileSync(`${modelDir}/POTION.txt`, `${dir}/POTION.txt`)
if (bible) {
  copyFileSync(source, `${dir}/bsb_topical_index.xlsx`)
  copyFileSync(bible, `${dir}/bsb.txt`)
}
const hash = data => createHash('sha256').update(data).digest('hex')
const releases = site ? JSON.parse(readFileSync(`${dir}/releases.json`)) : {}
const reader = modelDir && await readerId(manifest)
if (site && releases.stream.reader !== reader) throw Error('The pinned ZIP needs its matching reader')
const previous = {}
if (modelDir && !site) {
  const unpack = asset => JSON.parse(gunzipSync(readFileSync(`${dir}/${asset.hash}.gz`)))
  const entries = unpack(manifest.all)
  function publish(channel, scripture) {
    const json = serialize(manifest, scripture, entries, channel)
    // Recognize only the exact pre-credit serialization of this same build.
    const { topicCredit, ...legacy } = JSON.parse(json)
    previous[channel] = hash(JSON.stringify(legacy))
    releases[channel] = hash(json)
    writeFileSync(`${dir}/${releases[channel]}.json.gz`, gzipSync(json, { level: 9 }))
  }
  const ao = unpack(manifest.scripture)
  publish('ao', ao)
  if (manifest.model.bits === 3) {
    const { packSearch } = await import('./archive.mjs')
    const { openTopics } = await import('./topics.mjs')
    const { decodeModel } = await import('./model.mjs')
    const { prepare } = await import('../tiny.mjs')
    const { titles } = openTopics(manifest, ao, entries)
    const { instance } = await WebAssembly.instantiate(readFileSync(wasm))
    instance.exports.__wasm_call_ctors()
    const inflate = asset => gunzipSync(readFileSync(`${dir}/${asset.hash}.gz`))
    const { weights, vocabulary } = manifest.model
    const { vectors } = prepare(instance.exports, titles.map(t => t.title), inflate(vocabulary).toString(), decodeModel(inflate(weights), 3))
    const source = JSON.parse(gunzipSync(readFileSync('experiments/concordance/studio/bsb.json.gz')))
    const zip = await packSearch(source, ao, titles, manifest.sha256, weights.hash, vectors)
    // Old pages only accept a bare digest. They cannot safely install a new vocabulary.
    releases.stream = { hash: await releaseId(new Blob([zip])), reader }
    writeFileSync(`${dir}/${releases.stream.hash}.zip`, zip)
  }
  if (bible) {
    const data = readFileSync(bible)
    const direct = publisherText(data, manifest.names, hash(data))
    if (JSON.stringify(direct.refs) !== JSON.stringify(ao.refs)) throw Error('Check reference mapping before publishing')
    publish('berean', direct)
  }
  writeFileSync(`${dir}/releases.json`, JSON.stringify(releases))
}
const filename = releases.stream ? `${releases.stream.hash}.zip` : `${releases.ao}.json.gz`
const bytes = modelDir ? statSync(`${dir}/${filename}`).size + modelBytes : manifest.scripture.bytes + manifest.all.bytes
const { output } = await build({ base, configFile: false, publicDir: false,
  define: { DATA_MB: JSON.stringify((bytes / 1e6).toFixed(2)), BEREAN: JSON.stringify(!!modelDir), SOURCES: JSON.stringify(!!bible),
    READER: JSON.stringify(reader ?? ''), SOURCE_MB: JSON.stringify((sourceBytes / 1e6).toFixed(2)),
    CATALOG: JSON.stringify(modelDir ? manifest : null), RELEASES: JSON.stringify({ ...releases, previous }) },
  build: { outDir: dir, emptyOutDir: false, rolldownOptions: { input } } })
renameSync(`${dir}/${input}`, `${dir}/index.html`)
if (!site) copyFileSync(wasm, `${dir}/tiny.wasm`)
copyFileSync('experiments/concordance/studio/BLOOD-LICENSE.txt', `${dir}/BLOOD-LICENSE.txt`)
copyFileSync('THIRD_PARTY_NOTICES.md', `${dir}/THIRD_PARTY_NOTICES.md`)
for (const license of ['@zip.js/zip.js/LICENSE', '@faith-tools/sensible-ui/LICENSE.md', '@fontsource-variable/geist/LICENSE']) {
  appendFileSync(`${dir}/THIRD_PARTY_NOTICES.md`, `\n## ${license}\n\n` + readFileSync(`node_modules/${license}`))
}
if (modelDir) {
  const paths = ['/', '/tiny.wasm', '/POTION.txt', '/BLOOD-LICENSE.txt', '/THIRD_PARTY_NOTICES.md',
    ...[manifest.model.weights, manifest.model.vocabulary].map(item => `/${item.hash}.gz`),
    ...output.filter(file => file.fileName.startsWith('assets/')).map(file => '/' + file.fileName)]
  const integrity = paths.map(path => 'sha256-' + createHash('sha256').update(readFileSync(dir + (path === '/' ? '/index.html' : path))).digest('base64'))
  const version = hash(integrity.join())
  const sw = readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8')
  writeFileSync(`${dir}/sw.js`, `const paths = ${JSON.stringify(paths.map(path => base + path.slice(1)))}, integrity = ${JSON.stringify(integrity)}, reader = '${reader}', name = 'bsb-shell-${reader}-${version}'\n${sw}`)
}
