import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { prepare } from './engine.mjs'
import { queries, median } from '../snapshots.mjs'

const source = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const out = '.blood/offline'
mkdirSync(out, { recursive: true })
const wasm = readFileSync('.blood/search.wasm')
const module = new WebAssembly.Module(wasm)
console.log('Blood bytes, raw and gzip:', wasm.length, gzipSync(wasm, { level: 9 }).length)
const files = {}
function pack(key, books) {
  const count = books.reduce((n, book) => n + book.totalNumberOfVerses, 0)
  const chapters = books.reduce((n, book) => n + book.numberOfChapters, 0)
  const data = key === 'all' ? source : { books, translation: { ...source.translation,
    numberOfBooks: books.length, totalNumberOfVerses: count, totalNumberOfChapters: chapters } }
  const js = prepare(data)
  const blood = prepare(data, module)
  assert.equal(js.text.length, count)
  assert.deepEqual(blood.index, js.index)
  const bytes = gzipSync(JSON.stringify(data), { level: 9 })
  const hash = createHash('sha256').update(bytes).digest('hex')
  files[key] = { hash, bytes: bytes.length, name: key === 'all' ? 'Full Bible' : books[0].name, count }
  writeFileSync(`${out}/${hash}.gz`, bytes)
  if (key !== 'all' && key !== 'JHN') return
  for (const q of queries) assert.deepEqual(blood.search(q).rows, js.search(q).rows)
  const times = [[], []]
  for (let round = 0; round < 13; round++) {
    for (const i of [round % 2, 1 - round % 2]) {
      const start = performance.now()
      const reader = prepare(data, i ? module : undefined)
      if (round >= 2) times[i].push(performance.now() - start)
      assert.equal(reader.text.length, count)
    }
  }
  console.log(key, bytes.length, 'bytes, ms (TS, Blood Wasm):', times.map(median))
}
pack('all', source.books)
for (const book of source.books) pack(book.id, [book])
writeFileSync(`${out}/catalog.json`, JSON.stringify(files))
writeFileSync(`${out}/search.wasm`, wasm)
for (const name of ['index.html', 'app.js', 'sw.js']) copyFileSync(`offline/${name}`, `${out}/${name}`)
