import { createLookup } from '../../src/local-index.ts'

// The instance owns the corpus and scratch space for its entire lifetime.
export function createSearch(module, verses) {
  if (WebAssembly.Module.imports(module).length) throw Error('Unexpected host imports')
  const api = new WebAssembly.Instance(module).exports
  if (!(api.memory instanceof WebAssembly.Memory)) throw Error('Missing search memory')
  api.__wasm_call_ctors()
  const encoder = new TextEncoder()
  const text = encoder.encode(verses.join('\n'))
  const capacity = 1024
  const base = api.blood_alloc(text.length + verses.length + capacity, 16) >>> 0
  if (!base) throw Error('Cannot allocate search buffers')
  const query = base + text.length
  const output = query + capacity
  new Uint8Array(api.memory.buffer, base, text.length).set(text)
  const hits = new Uint8Array(api.memory.buffer, output, verses.length)
  const scratch = new Uint8Array(api.memory.buffer, query, capacity)
  function run(fn, term) {
    const { read, written } = encoder.encodeInto(term, scratch)
    if (read !== term.length) throw Error('Search is limited to 1,024 UTF-8 bytes')
    return fn(base, text.length, query, written, output, hits.length)
  }
  return {
    hits, memory: api.memory,
    search: term => run(api.search_verses, term),
    rank: term => run(api.rank_words, term),
  }
}

export function openIndex(module, index) {
  const { rank, hits } = createSearch(module, Object.keys(index.postings))
  return createLookup(index, term => {
    rank(term)
    return hits
  })
}
