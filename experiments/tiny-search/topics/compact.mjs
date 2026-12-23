import { rank, words } from '../tiny.mjs'

// The word order is significant for phrases and breaks ties in typo correction.
export function encodeVerses(text) {
  const ids = new Map(), sequence = []
  for (const verse of text) {
    for (const word of words(verse)) {
      if (!ids.has(word)) ids.set(word, ids.size + 1)
      sequence.push(ids.get(word))
    }
    sequence.push(0)
  }
  if (ids.size > 65535 || text.length > 65535) throw Error('BSB index capacity exceeded')
  const data = new DataView(new ArrayBuffer(sequence.length * 2))
  sequence.forEach((id, i) => data.setUint16(i * 2, id, true))
  return { dictionary: [...ids.keys()], data: new Uint8Array(data.buffer) }
}

// Two linear passes over token IDs. No decoded verse strings or per-word JS arrays.
export function compactIndex({ dictionary, data, count }) {
  const ids = new Map(dictionary.map((word, i) => [word, i + 1]))
  const tokens = new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2)
  if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    for (let i = 0; i < tokens.length; i++) tokens[i] = view.getUint16(i * 2, true)
  }
  const starts = new Uint32Array(count + 1), ends = new Uint32Array(ids.size + 1)
  let row = 0
  for (let i = 0; i < tokens.length; i++) {
    const id = tokens[i]
    if (id > ids.size) throw Error('Unknown token')
    if (id) ends[id]++
    else starts[++row] = i + 1
  }
  if (row !== count || starts[count] !== tokens.length) throw Error('Wrong verse count')
  for (let i = 1; i < ends.length; i++) ends[i] += ends[i - 1]
  const rows = new Uint16Array(tokens.length - count)
  row = count
  for (let i = tokens.length - 1; i >= 0; i--) {
    const id = tokens[i]
    if (id) rows[--ends[id]] = row
    else row--
  }
  const avg = rows.length / count
  const scores = new Float64Array(count)
  function lexicalScores(query) {
    scores.fill(0)
    for (const word of new Set(words(query))) {
      const id = ids.get(word)
      if (!id) continue
      const stop = ends[id + 1] ?? rows.length
      let df = 0
      for (let i = ends[id]; i < stop; i++) if (i === ends[id] || rows[i] !== rows[i - 1]) df++
      const idf = Math.log((count + 1) / (df + .5))
      for (let i = ends[id]; i < stop;) {
        const start = i, r = rows[i++]
        while (i < stop && rows[i] === r) i++
        const tf = i - start, length = starts[r + 1] - starts[r] - 1
        scores[r] += idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * length / avg))
      }
    }
    return scores
  }
  function matches(terms, phrase) {
    const needle = terms.map(t => ids.get(t))
    if (needle.includes(undefined)) return () => false
    return r => {
      const end = starts[r + 1] - 1
      if (!phrase) return needle.every(id => tokens.subarray(starts[r], end).includes(id))
      for (let i = starts[r]; i <= end - needle.length; i++) {
        if (tokens[i] === needle[0] && needle.every((id, j) => tokens[i + j] === id)) return true
      }
      return false
    }
  }
  return { lexicalScores, matches, terms: () => ids.keys(), bm25: q => rank(lexicalScores(q), false, 0) }
}
