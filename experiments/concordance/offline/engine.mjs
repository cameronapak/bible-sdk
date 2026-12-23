import { buildBSBIndex, readBSB } from '../../../src/bsb-snapshot.ts'
import { createLookup, rankWord } from '../../../src/local-index.ts'
import { openIndex } from '../search.mjs'

// Both engines share the structured feed parser, tokenizer and reference mapping.
// Blood builds the posting lists; the host materializes them in the portable format.
export function bloodIndex(source, module, subset = false) {
  const lines = []
  const { index, text } = readBSB(source, words => lines.push(words.join(' ')), subset)
  const corpus = lines.join('\n')
  const api = new WebAssembly.Instance(module).exports
  api.__wasm_call_ctors()
  const size = Math.ceil(corpus.length / 4) * 4
  const slots = 3 * 32768
  const pairs = index.lengths.reduce((n, count) => n + 2 * count, 0)
  const base = api.blood_alloc(size + 4 * (slots + pairs), 16) >>> 0
  if (!base) throw Error('Insufficient Wasm memory')
  new TextEncoder().encodeInto(corpus, new Uint8Array(api.memory.buffer, base, size))
  const output = base + size + 4 * slots
  const n = api.index_words(base, corpus.length, base + size, slots, output, pairs)
  if (!n) throw Error('Blood index capacity exceeded')
  const entries = new Uint32Array(api.memory.buffer, output, n)
  const postings = Object.create(null)
  const lists = new Map()
  for (let i = 0; i < n; i += 2) {
    const start = entries[i]
    let list = lists.get(start)
    if (!list) {
      let end = start
      while (end < corpus.length && corpus[end] !== ' ' && corpus[end] !== '\n') end++
      list = postings[corpus.slice(start, end)] = []
      lists.set(start, list)
    }
    list.push(entries[i + 1])
  }
  return { index: { ...index, postings }, text }
}

export function prepare(source, module) {
  const { index, text } = module ? bloodIndex(source, module) : buildBSBIndex(source)
  const words = Object.keys(index.postings)
  const hits = new Uint8Array(words.length)
  const lookup = module ? openIndex(module, index) : createLookup(index, term => {
    for (let i = 0; i < words.length; i++) hits[i] = rankWord(words[i], term)
    return hits
  })
  return { ...lookup, index, text }
}
