import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { Effect } from 'effect'
import { createSearch } from './search.mjs'

type Verse = { name: string; text: string }
const data: { books: { chapters: { verses: Verse[] }[] }[] } = JSON.parse(
  readFileSync(process.argv[2], 'utf8'),
)
const rows = data.books.flatMap(book => book.chapters.flatMap(c => c.verses))
const verses = rows.map(v => v.text)
assert(verses.every(v => !v.includes('\n')))
const bytes = readFileSync('.blood/search.wasm')
const wasm = createSearch(new WebAssembly.Module(bytes), verses)
const hits = new Uint8Array(rows.length)
function scan(term: string) {
  let count = 0
  for (let i = 0; i < verses.length; i++) {
    hits[i] = Number(term !== '' && verses[i].includes(term))
    count += hits[i]
  }
  return count
}
const effect = (term: string) => Effect.runSync(Effect.sync(() => scan(term)))
const terms = ['Jesus', 'love', 'in the beginning', 'faith', '“', 'no-such-phrase-xyz']
const initial = wasm.memory.buffer.byteLength
for (const term of [...terms, '', 'Jesus wept.', 'God\ncreated']) {
  const expected = scan(term)
  assert.equal(wasm.search(term), expected)
  assert.deepEqual(wasm.hits, hits)
  console.log(JSON.stringify(term), expected)
}
const engines = [scan, effect, wasm.search]
const times: number[][] = [[], [], []]
for (let round = 0; round < 36; round++) {
  for (let j = 0; j < engines.length; j++) {
    const i = (round + j) % engines.length
    const start = performance.now()
    for (const term of terms) engines[i](term)
    if (round >= 5) times[i].push((performance.now() - start) / terms.length)
  }
}
assert.equal(wasm.memory.buffer.byteLength, initial)
console.log('TS, Effect, Wasm (median batch ms/query)', times.map(t => t.sort((a, b) => a - b)[15]))
console.log('Wasm bytes, gzipped, linear memory:', bytes.length, gzipSync(bytes).length, initial)
