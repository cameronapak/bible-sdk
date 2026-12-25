// Intentionally small, editable English associations. No references or verse boosts.
export const groups = [
  'lonely loneliness alone forsaken forgotten abandoned deserted',
  'worry worrying worries anxious anxiety troubled afraid fear',
  'grief grieving sorrow mourn mourning brokenhearted weep',
  'forgive forgiveness forgave forgiven pardon mercy',
  'reconcile reconciliation peace peacemakers',
  'generosity generous giving give share sharing',
  'exhausted tired weary faint rest',
  'anger angry wrath rage furious',
  'gentle soft mild gentleness',
  'wealth wealthy money riches rich',
  'stranger foreigner alien newcomer immigrant',
  'poor needy poverty destitute',
  'kind kindness compassionate compassion',
  'jealous jealousy envy envious',
  'wisdom wise understanding insight',
  'gossip slander whisperer rumors',
  'faith trust believe believing',
  'pray prayer prayers petition',
  'ill sick sickness disease illness',
  'help helps rescue aid deliver',
].map(group => group.split(' '))

export function kernel(module) {
  const api = new WebAssembly.Instance(module).exports
  api.__wasm_call_ctors()
  return api
}

export const words = s => s.toLowerCase().match(/[a-z0-9]+/g) ?? []

// Stable row order resolves ties. Full ranks are needed only for fusion.
export function rank(scores, full = false, floor = -Infinity) {
  const ids = []
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] <= floor) continue
    if (full) { ids.push(i); continue }
    if (ids.length === 10 && scores[i] <= scores[ids[9]]) continue
    let j = ids.length
    while (j && scores[ids[j - 1]] < scores[i]) j--
    ids.splice(j, 0, i)
    if (ids.length > 10) ids.pop()
  }
  return full ? ids.sort((a, b) => scores[b] - scores[a]) : ids
}

export function prepare(api, text, vocabulary, table, vectors) {
  const n = text.length
  const postings = new Map()
  const lengths = vectors ? [] : text.map((verse, row) => {
    const tokens = words(verse)
    for (const w of tokens) {
      if (!postings.has(w)) postings.set(w, [])
      const pairs = postings.get(w)
      if (pairs.at(-2) === row) pairs[pairs.length - 1]++
      else pairs.push(row, 1)
    }
    return tokens.length
  })
  const size = Array.from(postings.values()).reduce((sum, pairs) => sum + pairs.length, 0)
  // Allocate once: growing Wasm memory would detach the earlier typed arrays.
  const capacity = 4096
  const extra = table ? 8 * n + 4 * (n + capacity + 64) + (n + 1) * 64 + table.length : 0
  const bytes = 16 * n + 4 * size + extra
  let ptr = api.blood_alloc(bytes, 16) >>> 0
  if (!ptr) throw Error('Allocation failed')
  function take(Type, count) {
    const view = new Type(api.memory.buffer, ptr, count)
    ptr += view.byteLength
    return view
  }
  const penalty = take(Float64Array, n), lexical = take(Float64Array, n)
  const pairs = take(Uint32Array, size)
  const avg = lengths.reduce((a, b) => a + b, 0) / n
  penalty.set(lengths.map(len => 1.2 * (.25 + .75 * len / avg)))
  let offset = 0
  for (const [w, rows] of postings) {
    pairs.set(rows, offset)
    postings.set(w, { ptr: pairs.byteOffset + offset * 4, count: rows.length,
      idf: Math.log((n + 1) / (rows.length / 2 + .5)) })
    offset += rows.length
  }
  function lexicalScores(s, expand) {
    const terms = new Map(words(s).map(w => [w, 1]))
    if (expand) for (const group of groups) {
      if (group.some(w => terms.get(w) === 1)) for (const w of group) if (!terms.has(w)) terms.set(w, .35)
    }
    lexical.fill(0)
    for (const [w, weight] of terms) {
      const p = postings.get(w)
      if (p && !api.accumulate(p.ptr, p.count, penalty.byteOffset, n, weight * p.idf, lexical.byteOffset, n)) throw Error('Bad posting')
    }
    return lexical
  }

  const bm25 = (s, expand = false, full = false) => rank(lexicalScores(s, expand), full, 0)
  // Borrowed views for training and reranking. Copy before the next search.
  const search = { bm25: s => bm25(s), concepts: s => bm25(s, true), lexicalScores, terms: () => postings.keys() }
  if (!table) return search
  const dictionary = new Map(vocabulary.split('\n').map((w, i) => [w, i]))
  if (table.length !== dictionary.size * 33) throw Error('Wrong embedding table')
  const fused = take(Float64Array, n), scores = take(Int32Array, n)
  const tokens = take(Uint32Array, capacity), pooled = take(Int32Array, 64)
  const docs = take(Int8Array, n * 64), query = take(Int8Array, 64), weights = take(Uint8Array, table.length)
  weights.set(table)
  function encode(s, target) {
    let count = 0
    for (const word of words(s)) {
      const start = count
      for (let i = 0; i < word.length;) {
        let end = word.length, id
        while (end > i) {
          id = dictionary.get((i ? '##' : '') + word.slice(i, end))
          if (id !== undefined) break
          end--
        }
        if (end === i) { count = start; break }
        if (count === capacity) throw Error('Too many tokens')
        tokens[count++] = id
        i = end
      }
    }
    if (!api.pool(weights.byteOffset, weights.length, tokens.byteOffset, count, pooled.byteOffset, 64)) throw Error('Bad token')
    const norm = Math.hypot(...pooled)
    for (let i = 0; i < 64; i++) target[i] = norm ? Math.round(127 * pooled[i] / norm) : 0
    return norm > 0
  }
  if (vectors) {
    if (vectors.length !== docs.length) throw Error('Wrong title vector count')
    docs.set(vectors)
    return { semanticScores }
  }
  text.forEach((verse, i) => encode(verse, docs.subarray(i * 64, i * 64 + 64)))
  function semanticScores(s) {
    if (!encode(s, query)) return null
    if (!api.dot(docs.byteOffset, docs.length, query.byteOffset, 64, scores.byteOffset, n)) throw Error('Bad vectors')
    return scores
  }
  function semantic(s, full = false) {
    const values = semanticScores(s)
    return values ? rank(values, full) : []
  }
  function hybrid(s) {
    fused.fill(0)
    for (const ids of [bm25(s, true, true), semantic(s, true)]) {
      scores.set(ids)
      if (!api.fuse(scores.byteOffset, ids.length, fused.byteOffset, n)) throw Error('Bad ranks')
    }
    return rank(fused, false, 0)
  }
  return { ...search, semantic, hybrid, semanticScores, vectors: docs }
}
