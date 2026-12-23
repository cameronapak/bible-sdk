import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createSearch, openIndex } from './search.mjs'
import { createLookup, tokens } from '../../src/local-index.ts'
import { buildBSBIndex } from '../../scripts/build-bsb-index.mjs'

const { index, text } = buildBSBIndex(JSON.parse(readFileSync(process.argv[2], 'utf8')))
assert(text[index.refs.indexOf('JHN.3.16')].includes('gave His one and only Son,'))
const bytes = readFileSync('.blood/search.wasm')
const { search } = openIndex(new WebAssembly.Module(bytes), index)
const ids = (q, fuzzy) => search(q, fuzzy).rows.map(i => index.refs[i])
for (const q of ['Jesus WEPT', 'jesys wept', 'jeuss wept', 'jsus wept', 'jessus wept', 'jesup wept', 'john 11:35', 'JHN.11.35']) {
  assert.equal(ids(q)[0], 'JHN.11.35', q)
}
for (const q of ['', '!', 'JHN.11.999', 'nonexistentword', 'jesys wept']) assert.deepEqual(ids(q, false), [])
assert.deepEqual(ids('love your enemeis'), ids('love your enemies'))
assert.deepEqual(ids('love your enemjes'), ids('love your enemies'))
for (const q of ['love your enemies', 'FAITH', 'in the beginning', 'jesus']) {
  const expected = index.refs.filter((_, i) => tokens(q).every(t => new RegExp(`\\b${t}\\b`, 'i').test(text[i])))
  assert.deepEqual(ids(q).sort(), expected.sort())
  assert.deepEqual(ids(q.split(' ').reverse().join(' ')), ids(q))
  console.log(q, expected.length, expected.slice(0, 4))
}
const pack = value => gzipSync(JSON.stringify(value), { level: 9 })
const compact = pack(index)
const offline = pack({ ...index, text })
console.log('verses, words, index bytes, offline bytes:', text.length, Object.keys(index.postings).length, compact.length, offline.length)
writeFileSync('.blood/BSB.index.json.gz', compact)
writeFileSync('.blood/BSB.offline.json.gz', offline)
const page = readFileSync('reader.html', 'utf8')
  .replace('/* engine */', () => [createSearch, tokens, createLookup, openIndex].join('\n'))
  .replace('WASM_BASE64', bytes.toString('base64'))
  .replace('VERSES_BASE64', offline.toString('base64'))
writeFileSync('.blood/reader.html', page)
