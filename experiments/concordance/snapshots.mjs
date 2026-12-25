import { buildBSBIndex, readBSB } from '../../src/bsb-snapshot.ts'
import { createLookup, rankWord, tokens } from '../../src/local-index.ts'
import { openIndex } from './search.mjs'

export const modes = ['prebuilt', 'local', 'scan']
export const queries = ['world loved', 'love your enemies', 'love your enemeis', 'jesys wept',
  'faith', 'the', 'John 11:35', 'JHN.11.999', 'zzzzzxx', 'WEPT, Jesus!', 'jsus wept', 'went', 'faith faith']

export function check(ok, message) {
  if (!ok) throw Error(message)
}

// Same terms and ordering as the index, but no word-to-verse lists.
function scan(source) {
  const dictionary = new Set()
  const lines = []
  const { index } = readBSB(source, words => {
    for (const word of words) dictionary.add(word)
    lines.push(` ${words.join(' ')} `)
  })
  const { search: reference } = createLookup({ ...index, postings: {} }, () => [])
  function search(input) {
    if (/\d+[:.]\d+$/.test(input.trim())) return reference(input).rows
    const terms = []
    for (const term of new Set(tokens(input))) {
      if (dictionary.has(term)) terms.push([[` ${term} `, 5]])
      else {
        if (!/^[a-z]{3,}$/.test(term)) return []
        const hits = []
        for (const word of dictionary) {
          const score = rankWord(word, term)
          if (score) hits.push([` ${word} `, score])
        }
        if (!hits.length) return []
        terms.push(hits.sort((a, b) => b[1] - a[1]))
      }
    }
    if (!terms.length) return []
    const scores = new Uint16Array(lines.length)
    const rows = []
    verse: for (let i = 0; i < lines.length; i++) {
      term: for (const alternatives of terms) {
        for (const [word, score] of alternatives) {
          if (lines[i].includes(word)) {
            scores[i] += score
            continue term
          }
        }
        continue verse
      }
      rows.push(i)
    }
    return rows.sort((a, b) => scores[b] - scores[a] || index.lengths[a] - index.lengths[b] || a - b)
  }
  return { index, search }
}

export function open(mode, json, wasm) {
  const data = JSON.parse(json)
  const source = mode === 'prebuilt' ? null : data
  if (mode === 'scan') return { source, ...scan(source) }
  check(mode === 'prebuilt' || mode === 'local', 'Unknown mode')
  const index = source ? buildBSBIndex(source).index : data
  check(index.format === 1 && index.edition === 'BSB' && index.provider === 'helloao'
    && /^[a-f0-9]{64}$/.test(index.revision), 'Wrong snapshot')
  let lookup
  if (wasm) lookup = openIndex(new WebAssembly.Module(wasm), index)
  else {
    const words = Object.keys(index.postings)
    const scores = new Uint8Array(words.length)
    lookup = createLookup(index, term => {
      for (let i = 0; i < words.length; i++) scores[i] = rankWord(words[i], term)
      return scores
    })
  }
  return { source, index, search: query => lookup.search(query).rows }
}

export function median(values) {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
}

export function benchmark(full, prebuilt, wasm) {
  const names = wasm ? [...modes, 'blood'] : modes
  const times = Object.fromEntries(names.map(name => [name, { open: [] }]))
  const engines = {}
  const rotate = n => names.slice(n).concat(names.slice(0, n))
  for (let round = 0; round < 5; round++) {
    for (const name of rotate(round % names.length)) {
      const start = performance.now()
      engines[name] = name === 'blood' ? open('prebuilt', prebuilt, wasm)
        : open(name, name === 'prebuilt' ? prebuilt : full)
      times[name].open.push(performance.now() - start)
    }
  }
  check(JSON.stringify(engines.local.index) === prebuilt, 'Prebuilt index does not match this snapshot')
  const counts = {}
  for (const query of queries) {
    const expected = engines.prebuilt.search(query).map(i => engines.prebuilt.index.refs[i])
    counts[query] = expected.length
    for (const [name, engine] of Object.entries(engines)) {
      if (name === 'prebuilt') continue
      const results = engine.search(query).map(i => engine.index.refs[i])
      check(JSON.stringify(results) === JSON.stringify(expected), `${name}: ${query}`)
    }
  }
  check(counts['love your enemeis'] > 0 && counts['love your enemeis'] === counts['love your enemies'] && counts.faith > 0
    && counts['JHN.11.999'] === 0, 'Unexpected BSB corpus')
  for (let round = 0; round < 14; round++) {
    for (const name of rotate(round % names.length)) {
      for (const query of queries.slice(0, 7)) {
        const repeat = query === 'John 11:35' ? 1000 : query === 'the' ? 1 : name === 'scan' ? 4 : 32
        const start = performance.now()
        let total = 0
        for (let n = 0; n < repeat; n++) total += engines[name].search(query).length
        const elapsed = (performance.now() - start) / repeat
        check(total === repeat * counts[query], query)
        if (round >= 3) (times[name][query] ??= []).push(elapsed)
      }
    }
  }
  for (const row of Object.values(times)) {
    for (const [key, values] of Object.entries(row)) row[key] = +median(values).toFixed(4)
  }
  return { counts, times }
}
