import { dlopen, ptr } from 'bun:ffi'
import { readFileSync } from 'node:fs'
import { createLookup, rankWord } from '../../src/local-index.ts'
import { check, median, queries } from './snapshots.mjs'

const index = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const words = Object.keys(index.postings)
const dictionary = Buffer.from(words.join('\n'))
const scores = new Uint8Array(words.length)
const nativeScores = new Uint8Array(words.length)
const { symbols } = dlopen('.blood/search.so', {
  blood_thread_enter: { args: [], returns: 'i32' },
  blood_thread_leave: { args: [], returns: 'void' },
  blood_last_trap_code: { args: [], returns: 'i32' },
  rank_words: { args: ['ptr', 'usize', 'ptr', 'usize', 'ptr', 'usize'], returns: 'void' },
})
symbols.blood_thread_enter()
try {
  let validating = true
  const native = createLookup(index, term => {
    const query = Buffer.from(term)
    if (validating) nativeScores.fill(255)
    symbols.rank_words(ptr(dictionary), dictionary.length, ptr(query), query.length, ptr(nativeScores), nativeScores.length)
    check(symbols.blood_last_trap_code() === 0, 'Blood trap')
    if (validating) check(!nativeScores.includes(255), `Unwritten native scores: ${term}`)
    return nativeScores
  })
  const js = createLookup(index, term => {
    for (let i = 0; i < words.length; i++) scores[i] = rankWord(words[i], term)
    return scores
  })
  for (const query of queries) {
    check(JSON.stringify(js.search(query).rows) === JSON.stringify(native.search(query).rows), query)
  }
  check(native.search('love your enemeis').rows.length > 0, 'Missing BSB typo match')
  validating = false
  for (const query of ['love your enemeis', 'jesys wept']) {
    const times = [[], []]
    for (let n = 0; n < 36; n++) {
      for (const i of [n % 2, 1 - n % 2]) {
        const engine = i ? native : js
        const start = performance.now()
        for (let j = 0; j < 8; j++) engine.search(query)
        if (n >= 5) times[i].push((performance.now() - start) / 8)
      }
    }
    console.log(query, 'Bun, Bun + native Blood ms:', times.map(median))
  }
} finally {
  symbols.blood_thread_leave()
}
