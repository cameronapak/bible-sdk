import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { readBSB } from '../../src/bsb-snapshot.ts'
import { prepare } from './tiny.mjs'
import { candidates, covers, features, predict, protect } from './rerank.mjs'
import { cases } from './cases.mjs'
import { fresh } from './fresh.mjs'

const dir = process.argv[2]
const source = JSON.parse(gunzipSync(readFileSync(new URL('../concordance/studio/bsb.json.gz', import.meta.url))))
const { index, text } = readBSB(source, () => {})
const testBooks = new Set(source.books.filter((_, i) => i % 5 === 0).map(b => b.id))
const sections = []
for (const book of source.books) for (const { chapter } of book.chapters) {
  let titles = [], current
  for (const part of chapter.content) {
    if (part.type === 'heading') titles.push(part.content.join(' '))
    if (part.type !== 'verse') continue
    if (titles.length) {
      current = new Set()
      for (const title of titles) sections.push({ title, targets: current, test: testBooks.has(book.id) })
      titles = []
    }
    current?.add(`${book.id}.${chapter.number}.${part.number}`)
  }
}
const trainTitles = new Set(sections.filter(s => !s.test).map(s => s.title.toLowerCase()))
const held = sections.filter(s => s.test && !trainTitles.has(s.title.toLowerCase()))
const wasm = new WebAssembly.Module(readFileSync(`${dir}/tiny.wasm`))
function open(refs, lines) {
  const api = new WebAssembly.Instance(wasm).exports
  api.__wasm_call_ctors()
  const engine = prepare(api, lines, readFileSync(`${dir}/words.txt`, 'utf8'), readFileSync(`${dir}/potion.q4`))
  return (s, vectors) => candidates(engine, refs, lines, s, vectors)
}

// Fit one pairwise logistic ranking model per feature set. For each title,
// a candidate from its section should outrank a competing retrieved verse.
function fit(pairs, width) {
  if (!pairs.length) throw Error('No training pairs')
  const w = Array(width).fill(0)
  for (let epoch = 0; epoch < 100; epoch++) {
    const grad = Array(width).fill(0)
    for (const delta of pairs) {
      const p = 1 / (1 + Math.exp(w.reduce((sum, v, k) => sum + v * delta[k], 0)))
      for (let k = 0; k < width; k++) grad[k] += p * delta[k]
    }
    for (let k = 0; k < width; k++) w[k] += 2 * (grad[k] / pairs.length - .005 * w[k])
  }
  return w
}

const trainIds = index.refs.map((_, i) => i).filter(i => !testBooks.has(index.refs[i].split('.')[0]))
const trainRefs = trainIds.map(i => index.refs[i])
const training = open(trainRefs, trainIds.map(i => text[i]))
const model = { revision: index.revision, features }
for (const vectors of [false, true]) {
  const pairs = []
  let used = 0
  for (const { title, targets, test } of sections) {
    if (test) continue
    const rows = training(title, vectors)
    const pos = rows.filter(r => targets.has(trainRefs[r.i]))
    const neg = rows.filter(r => !targets.has(trainRefs[r.i]))
    if (pos.length && neg.length) used++
    for (const a of pos) for (const b of neg) pairs.push(a.x.map((v, k) => v - b.x[k]))
  }
  const name = vectors ? 'semantic' : 'local'
  model[name] = fit(pairs, vectors ? 5 : 3)
  console.log(name, { used, pairs: pairs.length, weights: model[name] })
}
writeFileSync(`${dir}/weights.json`, JSON.stringify(model))
const lab = open(index.refs, text)
function evaluate(name, queries) {
  const records = []
  for (const { title, targets } of queries) {
    const plain = lab(title, false), combined = lab(title, true)
    const concepts = plain.map(r => r.i)
    const local = predict(plain, model.local), semantic = predict(combined, model.semantic)
    const locked = protect(plain)
    const covered = covers(plain, text, title)
    const lists = { concepts, local, semantic, gated: locked ? concepts : semantic, coverage: covered ? concepts : semantic }
    const hits = {}
    for (const [key, ids] of Object.entries(lists)) hits[key] = ids.findIndex(i => targets.has(index.refs[i])) + 1
    records.push({ title, targets: [...targets], locked, covered, hits })
  }
  const counts = {}
  for (const k of Object.keys(records[0].hits)) {
    counts[k] = [1, 3, 10].map(limit => records.filter(r => r.hits[k] && r.hits[k] <= limit).length)
  }
  console.log(name, queries.length, counts, 'locked', records.filter(r => r.locked).length)
  return records
}
const prompts = [...cases, ...fresh].map(([title, ids]) => {
  const targets = new Set()
  for (const part of ids.split(' ')) {
    const [first, last] = part.split('-')
    const start = index.refs.indexOf(first), end = last ? index.refs.indexOf(first.replace(/\d+$/, last)) : start
    if (start < 0 || end < start) throw Error(part)
    for (let i = start; i <= end; i++) targets.add(index.refs[i])
  }
  return { title, targets }
})
console.log('training titles', sections.filter(s => !s.test).length)
writeFileSync(`${dir}/evaluation.json`, JSON.stringify({ books: [...testBooks],
  headings: evaluate('held-out headings', held), prompts: evaluate('prompts', prompts.slice(0, cases.length)),
  fresh: evaluate('new prompts', prompts.slice(cases.length)) }))
