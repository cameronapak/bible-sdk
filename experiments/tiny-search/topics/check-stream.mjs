// Compare a built Q3 preview to the unindexed snapshot and the original Blood scorer.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { kernel, prepare } from '../tiny.mjs'
import { compactIndex } from './compact.mjs'
import { decodeModel } from './model.mjs'
import { holdout, paraphrases } from './queries.mjs'
import { combine, createRetriever, reference } from './retrieve.mjs'
import { openStream } from './stream.mjs'
import { openTopics } from './topics.mjs'

const read = path => readFileSync(`${process.argv[2]}/${path}`)
const unpack = asset => gunzipSync(read(`${asset.hash}.gz`))
const catalog = JSON.parse(read('topics.json'))
const { stream } = JSON.parse(read('releases.json'))
assert.doesNotMatch(String(stream), /^[a-f0-9]{64}$/, 'legacy readers must reject reader-bound updates')
const bytes = read(`${stream.hash}.zip`)
const file = new Blob([bytes])
const { index, scripture, directory } = await openStream(file, [stream], catalog)
const wrongVocabulary = { ...catalog, model: { ...catalog.model, vocabulary: { hash: '0'.repeat(64) } } }
await assert.rejects(openStream(file, [stream], wrongVocabulary), /Unrecognized/)
bytes[300000] ^= 1
await assert.rejects(openStream(new Blob([bytes]), [stream], catalog), /Unrecognized/)
await assert.rejects(openStream(file.slice(0, -1), [stream], catalog), /Unrecognized/)
const original = JSON.parse(unpack(catalog.scripture))
assert.deepEqual(scripture.refs, original.refs)
const { titles } = openTopics(catalog, original, JSON.parse(unpack(catalog.all)))
assert.deepEqual(directory.titles, titles)
const { text } = await scripture.page([{ start: 0, end: original.refs.length - 1 }])
assert.deepEqual(Object.values(text), original.text)
const chapter = await scripture.page(reference('John 5:3–5', scripture.refs))
assert.deepEqual(Object.keys(chapter.text).map(i => scripture.refs[i]), original.refs.filter(r => r.startsWith('JHN.5.')))

const module = new WebAssembly.Module(read('tiny.wasm'))
const { vocabulary, weights, bits } = catalog.model
const model = [titles.map(t => t.title), unpack(vocabulary).toString(), decodeModel(unpack(weights), bits)]
const live = prepare(kernel(module), ...model)
assert.deepEqual(index.vectors, live.vectors)
const baseline = createRetriever(original.text, prepare(kernel(module), original.text), live)
const search = createRetriever(undefined, compactIndex(index), prepare(kernel(module), ...model, index.vectors))
const queries = [...paraphrases, ...holdout].map(([q]) => q)
queries.push('Love', 'love your enemies', 'enemies love your', 'forgivness', 'holy holy holy', 'the', 'zzzzzz')
for (const q of queries) assert.deepEqual(search(q), baseline(q), q)
console.log(`${original.refs.length} verses, ${titles.length} titles and ${queries.length} searches matched`)

if (process.argv[3]) {
  queries.push('John 3:16', 'John 5:3–5', 'John 5:4', 'For God so loved', 'fogriveness', 'I am not alone')
  const output = execFileSync(process.argv[3], [process.argv[2], ...queries], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const pages = output.split('Berean Standard Bible · Public domain · AO Lab · Berean Bible Index\n')
  assert.equal(pages.pop(), '')
  assert.equal(pages.length, queries.length)
  for (const [i, q] of queries.entries()) {
    const refs = reference(q, original.refs)
    const { rows, matches, corrections, preview } = refs ? { rows: [], matches: [] } : search(q)
    const topics = matches.map(id => titles[id])
    const links = refs ?? (preview && !rows.length ? combine(topics) : rows.map(start => ({ start, end: start })))
    const lines = topics.map(t => `Topic: ${t.title}`)
    if (corrections) lines.push(`Correction: ${corrections[0]}`)
    for (const { start, end } of links.slice(0, 8)) {
      lines.push(original.refs[start] + (end === start ? '' : `–${original.refs[end]}`))
      for (let r = start; r <= end; r++) lines.push(`${original.refs[r].split('.')[2]} ${original.text[r]}`)
    }
    if (!links.length) lines.push('No passage selected.')
    assert.equal(pages[i], lines.join('\n') + '\n', q)
  }
  console.log(`${pages.length} native first pages matched, including verse text`)
}
