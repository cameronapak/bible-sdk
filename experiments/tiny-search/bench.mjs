import { cases } from './cases.mjs'
import { prepare, rank, words } from './tiny.mjs'
import * as ort from './ort.wasm.min.mjs'
import { Tokenizer } from './tokenizers.min.mjs'

const json = file => fetch(file).then(r => r.json())
const bytes = file => fetch(file).then(r => r.bytes())
const [refs, text] = await json('verses.json')
const n = refs.length
const wasm = await WebAssembly.compile(await bytes('tiny.wasm'))
function kernel() {
  const api = new WebAssembly.Instance(wasm).exports
  api.__wasm_call_ctors()
  return api
}
const vocabulary = await fetch('words.txt').then(r => r.text())
const table = await bytes('potion.q4')
const start = performance.now()
const tiny = prepare(kernel(), text, vocabulary, table)
export const prepMs = performance.now() - start

// Reproduce the blind test with the same top-ten selection on every path.
const postings = new Map()
const lengths = text.map((verse, i) => {
  const tokens = words(verse)
  for (const token of tokens) {
    if (!postings.has(token)) postings.set(token, new Map())
    const rows = postings.get(token)
    rows.set(i, (rows.get(i) ?? 0) + 1)
  }
  return tokens.length
})
const avg = lengths.reduce((a, b) => a + b) / n
function lexical(s, full = false) {
  const scores = new Float64Array(n)
  for (const token of new Set(words(s))) {
    const rows = postings.get(token)
    if (!rows) continue
    const idf = Math.log((n + 1) / (rows.size + .5))
    for (const [i, tf] of rows) scores[i] += idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * lengths[i] / avg))
  }
  return rank(scores, full, 0)
}

ort.env.wasm.numThreads = 1
const tokenizer = new Tokenizer(await json('tokenizer.json'), await json('tokenizer_config.json'))
const model = await ort.InferenceSession.create(await bytes('model_quantized.onnx'), { executionProviders: ['wasm'] })
const api = kernel(), dim = 384, len = n * dim
const base = api.blood_alloc(len + dim + 4 * n, 16) >>> 0
const corpus = await bytes('verses.i8')
if (!base || corpus.length !== len) throw Error('Wrong corpus size')
new Uint8Array(api.memory.buffer, base, len).set(corpus)
const q = new Int8Array(api.memory.buffer, base + len, dim)
const out = new Int32Array(api.memory.buffer, base + len + dim, n)
async function mini(s, full = false) {
  const { ids } = tokenizer.encode(s)
  const tensor = xs => new ort.Tensor('int64', BigInt64Array.from(xs, BigInt), [1, ids.length])
  const result = await model.run({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)), token_type_ids: tensor(ids.map(() => 0)) })
  const hidden = result[model.outputNames[0]].data, vector = new Float32Array(dim)
  for (let i = 0; i < hidden.length; i++) vector[i % dim] += hidden[i]
  const scale = 127 / Math.hypot(...vector)
  q.set(vector.map(x => Math.round(x * scale)))
  if (!api.dot(base, len, q.byteOffset, dim, out.byteOffset, n)) throw Error('Bad MiniLM vectors')
  return rank(out, full)
}
async function fusion(s) {
  const scores = new Float64Array(n)
  for (const ids of [lexical(s, true), await mini(s, true)]) ids.forEach((id, j) => scores[id] += 1 / (61 + j))
  return rank(scores)
}
const { bm25, concepts, semantic, hybrid } = tiny
export const engines = { lexical, mini, fusion, bm25, concepts, semantic, hybrid }

export async function bench() {
  const rows = cases.map(([query, target]) => {
    const matches = new Set()
    for (const part of target.split(' ')) {
      const [first, end] = part.split('-')
      const from = refs.indexOf(first), to = end ? refs.indexOf(first.replace(/\d+$/, end)) : from
      if (from < 0 || to < from) throw Error(part)
      for (let i = from; i <= to; i++) matches.add(i)
    }
    return { query, target, matches, hits: {} }
  })
  const names = Object.keys(engines), times = Object.fromEntries(names.map(k => [k, []]))
  for (const name of names) await engines[name]('grace and truth')
  for (let pass = 0; pass < 3; pass++) {
    for (const [i, row] of rows.entries()) {
      for (let j = 0; j < names.length; j++) {
        const name = names[(i + j + pass) % names.length]
        const t = performance.now(), ids = await engines[name](row.query)
        times[name].push(performance.now() - t)
        const top = ids.map(id => refs[id]).join(' ')
        if (pass && row.hits[name].top !== top) throw Error(`Unstable ${name}`)
        row.hits[name] = { top, hit: ids.findIndex(id => row.matches.has(id)) + 1 }
      }
      if (row.hits.lexical.top !== row.hits.bm25.top) throw Error(`BM25 mismatch: ${row.query}`)
    }
  }
  const summary = {}
  for (const name of names) {
    const ms = times[name].sort((a, b) => a - b)
    const count = (k, group = rows) => group.filter(r => r.hits[name].hit && r.hits[name].hit <= k).length
    summary[name] = { top1: count(1), top3: count(3), top10: count(10), literal: count(10, rows.slice(0, 6)),
      paraphrase: count(10, rows.slice(6, 18)), prompts: count(10, rows.slice(18)),
      median: ms[Math.floor(ms.length / 2)], p95: ms[Math.ceil(ms.length * .95) - 1] }
  }
  return { prepMs, summary, rows: rows.map(({ query, target, hits }) => ({ query, target, hits })) }
}
