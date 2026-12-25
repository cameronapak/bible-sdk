import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Script } from 'node:vm'
import { installedFile, saveFile } from './portable.mjs'

const worker = new Script(readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8'))
const origin = 'https://example.org', home = '/portable-search/'
const notices = ['POTION.txt', 'BLOOD-LICENSE.txt', 'THIRD_PARTY_NOTICES.md']
const model = reader => ({ weights: { hash: '0'.repeat(64) }, vocabulary: { hash: reader.repeat(64) } })

// Run real install, activate and fetch handlers against an offline CacheStorage per test.
function browser() {
  const stores = new Map()
  const path = input => new URL(input.url ?? input, origin + home).pathname
  const httpCache = new Map()
  let self, generation
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async name => stores.delete(name),
    async match(input, { cacheName }) {
      const hit = stores.get(cacheName)?.get(path(input))
      return hit instanceof Response ? hit.clone() : hit
    },
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map())
      const entries = stores.get(name)
      return {
        put: async (input, response) => entries.set(path(input), response),
        async addAll(paths) {
          for (const input of paths) {
            const url = path(input)
            if (!httpCache.has(url) || input.cache === 'reload') httpCache.set(url, generation)
            entries.set(url, httpCache.get(url))
          }
        },
      }
    },
  }
  async function deploy(reader, stream) {
    generation = reader
    const name = `bsb-shell-${reader}-${stream}`
    const paths = ['', 'tiny.wasm', ...notices, `assets/${reader}.js`, ...Object.values(model(reader)).map(m => `${m.hash}.gz`)]
    self = {}
    worker.runInNewContext({ self, caches, name, reader, paths: paths.map(p => home + p), integrity: paths.map(() => 'sha256-fixture'),
      URL, Request, Response, location: { origin }, clients: { claim: async () => {} }, fetch() { throw Error('Offline') } })
    for (const handler of [self.oninstall, self.onactivate]) {
      await new Promise((resolve, reject) => handler({ waitUntil: task => task.then(resolve, reject) }))
    }
    return stores.get(name)
  }
  function get(input) {
    let response
    self.onfetch({ request: { method: 'GET', url: origin + home + input }, respondWith: task => { response = task } })
    return response
  }
  const save = (reader, hash, previous) => saveFile(caches, { channel: 'stream', hash, file: new Blob([hash]) }, reader, previous)
  const legacySave = async hash => (await caches.open('bsb-library-v1')).put('./installed-bible',
    new Response(hash, { headers: { 'X-Hash': hash, 'X-Source': 'stream' } }))
  return { deploy, save, get, stores, legacySave, saved: () => installedFile(caches) }
}

test('an old tab cannot install a ZIP after registering a different or incomplete reader', async () => {
  const { deploy, save, saved } = browser()
  const shell = await deploy('b', 'zip-b')
  await assert.rejects(save('a', 'zip-a'), { name: 'InvalidStateError' })
  assert.equal(await saved(), undefined)
  await save('b', 'zip-b')
  for (const path of ['', 'assets/b.js', 'tiny.wasm', ...notices, `${model('b').vocabulary.hash}.gz`]) {
    shell.delete(home + path)
    await assert.rejects(save('b', 'replacement', { reader: 'b', hash: 'zip-b', channel: 'stream' }), { name: 'InvalidStateError' })
    assert.equal((await saved()).headers.get('X-Hash'), 'zip-b')
    shell.set(home + path, 'b')
  }
})

test('same ZIP with different vocabulary keeps the pinned shell and its notices through the next upgrade', async () => {
  const { deploy, save, get, saved } = browser()
  await deploy('a', 'zip-a')
  await save('a', 'zip-a')
  for (const [reader, hash] of [['b', 'zip-a'], ['c', 'zip-c']]) {
    await deploy(reader, hash)
    assert.equal((await saved()).headers.get('X-Reader'), 'a')
    assert.equal(await get(''), 'a')
    assert.equal(await get('?blind=1'), 'a')
    assert.equal(await get('?upgrade=1'), reader)
    assert.equal(await get('assets/a.js'), 'a')
    assert.equal(await get(`${model('a').vocabulary.hash}.gz`), 'a')
    for (const asset of ['tiny.wasm', ...notices]) {
      assert.equal(await get(asset), 'a')
      assert.equal(await get(`${asset}?reader=a`), 'a')
      assert.equal(await get(`${asset}?reader=${reader}`), reader)
    }
    assert.equal(get('releases.json'), undefined)
  }
  await save('c', 'zip-c', { reader: 'a', hash: 'zip-a', channel: 'stream' })
  assert.equal(await get(''), 'c')
  assert.equal(await get('POTION.txt'), 'c')
  await deploy('c', 'next')
  assert.equal((await get('POTION.txt?reader=a')).type, 'error')
})

test('an unpinned pre-migration ZIP retains its original shell and plain license links offline', async () => {
  const { deploy, save, get, stores, legacySave, saved } = browser()
  const original = await deploy('a', 'zip-a')
  await legacySave('zip-a')
  stores.delete('bsb-shell-a-zip-a')
  stores.set('bsb-shell-legacy', original)
  await deploy('b', 'zip-a')
  assert.equal(await get(''), 'a')
  assert.equal(await get('?upgrade=1'), 'b')
  await deploy('c', 'zip-c')
  assert.equal(await get(''), 'a')
  for (const notice of notices) assert.equal(await get(notice), 'a')
  await save('c', 'zip-c', { channel: 'stream', hash: 'zip-a', reader: null })
  await legacySave('old-tab')
  assert.equal((await saved()).headers.get('X-Hash'), 'zip-c')
  assert.equal(await get(''), 'c')
})

test('two tabs replacing the same installation cannot both win', async () => {
  const { deploy, save, saved } = browser()
  await deploy('a', 'zip-a')
  await save('a', 'zip-a')
  const previous = { reader: 'a', hash: 'zip-a', channel: 'stream' }
  const results = await Promise.allSettled([save('a', 'first', previous), save('a', 'second', previous)])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  await assert.rejects(save('a', 'stale', previous), { name: 'InvalidStateError' })
  assert.match((await saved()).headers.get('X-Hash'), /^(first|second)$/)
})
