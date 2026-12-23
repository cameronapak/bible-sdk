import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { rankWord } from '../../src/local-index.ts'
import { createSearch } from './search.mjs'

const index = JSON.parse(gunzipSync(readFileSync('.blood/BSB.index.json.gz')))
const words = Object.keys(index.postings)
const blood = createSearch(new WebAssembly.Module(readFileSync('.blood/search.wasm')), words)
const scores = new Uint8Array(words.length)
function typescript(term) {
  for (let i = 0; i < words.length; i++) scores[i] = rankWord(words[i], term)
}
const queries = ['jesys', 'enemeis', 'jesup', 'jessus', 'jsus', 'faiht', 'gracr', 'redemptoin']
for (const term of [...queries, 'jesus', 'it', '']) {
  typescript(term)
  blood.rank(term)
  assert.deepEqual(scores, blood.hits, term)
}
const runs = [typescript, blood.rank]
const times = [[], []]
for (let round = 0; round < 36; round++) {
  for (const i of [round % 2, 1 - round % 2]) {
    const start = performance.now()
    for (const term of queries) runs[i](term)
    if (round >= 5) times[i].push((performance.now() - start) / queries.length)
  }
}
console.log(words.length, 'words. Median ms/term (TypeScript, Blood Wasm):', times.map(t => t.sort((a, b) => a - b)[15]))
