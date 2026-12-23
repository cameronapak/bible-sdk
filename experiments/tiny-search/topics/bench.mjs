import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { prepare } from '../tiny.mjs'
import { openTopics, normalize } from './topics.mjs'
import { decodeModel } from './model.mjs'
import { createRetriever } from './retrieve.mjs'
import { paraphrases, holdout, misses, junk } from './queries.mjs'

for (const dir of process.argv.slice(2)) {
  const read = file => readFileSync(`${dir}/${file}`)
  const unpack = item => gunzipSync(read(`${item.hash}.gz`))
  const m = JSON.parse(read('topics.json'))
  const scripture = JSON.parse(unpack(m.scripture))
  const { titles } = openTopics(m, scripture, JSON.parse(unpack(m.all)))
  const module = new WebAssembly.Module(read('tiny.wasm'))
  function kernel() {
    const api = new WebAssembly.Instance(module).exports
    api.__wasm_call_ctors()
    return api
  }
  const vocabulary = unpack(m.model.vocabulary).toString(), weights = unpack(m.model.weights)
  const model = prepare(kernel(), titles.map(t => t.title), vocabulary, decodeModel(weights, m.model.bits))
  const search = createRetriever(scripture.text, prepare(kernel(), scripture.text), model)
  console.log(m.model.name, m.model.weights.bytes + m.model.vocabulary.bytes, 'bytes', vocabulary.split('\n').length, 'tokens')
  for (const [name, cases] of Object.entries({ paraphrases, holdout, misses })) {
    const ranks = [], opened = [], suggested = []
    for (const [query, targets] of cases) {
      const expected = targets.map(normalize)
      const hit = i => expected.includes(titles[i].key)
      ranks.push(model.semantic(query).findIndex(hit) + 1)
      const result = search(query)
      if (result.matches.length) suggested.push(result.matches.some(hit))
      if (result.preview && !result.rows.length) opened.push({ query, hit: result.matches.some(hit) })
    }
    console.log(name, cases.length, 'top 1/3/10', [1, 3, 10].map(k => ranks.filter(r => r && r <= k).length),
      'suggested', suggested.length, 'with target', suggested.filter(Boolean).length,
      'auto-opened', opened.length, 'without target', opened.filter(o => !o.hit).map(o => o.query))
  }
  console.log('junk suggestions', junk.filter(q => search(q).matches.length))
  const times = []
  for (let pass = 0; pass < 4; pass++) for (const [query] of [...paraphrases, ...holdout]) {
    const t = performance.now()
    search(query)
    if (pass) times.push(performance.now() - t)
  }
  times.sort((a, b) => a - b)
  console.log('unified ms p50/p95', [0.5, 0.95].map(p => times[Math.floor(p * times.length)].toFixed(2)))
}
