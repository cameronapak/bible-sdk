import { tryParsePassage } from 'grab-bcv'
import { rankWord } from '../../../src/local-index.ts'
import { rank, words } from '../tiny.mjs'

// An empty list is a reference with no matching text. Never send it to AI.
export function reference(query, refs) {
  if (!/\d/.test(query)) return
  const parsed = tryParsePassage(query.replace(/[–—]/g, '-'))
  if (!parsed.ok) {
    if (parsed.error.details?.book || /\d[:.]\d|\d:$/.test(query)) return []
    return
  }
  const { start, end } = parsed.value
  if (start.book !== end.book || !start.chapter || !end.chapter) return []
  function position(point, last) {
    const prefix = `${point.book}.${point.chapter}.`
    if (point.verse) return refs.indexOf(prefix + point.verse)
    return last ? refs.findLastIndex(id => id.startsWith(prefix)) : refs.findIndex(id => id.startsWith(prefix))
  }
  const first = position(start, false), last = position(end, true)
  return first < 0 || last < first || last - first > 500 ? [] : [{ start: first, end: last }]
}

// An overlap counts once per topic, never once per verse. Display an actual
// indexed range, not a new span assembled from unrelated neighboring links.
export function combine(topics) {
  const candidates = []
  for (const [i, topic] of topics.entries()) {
    for (const [j, link] of topic.links.entries()) {
      const weight = 1 / ((1 + i * 0.45) * (4 + j))
      candidates.push({ ...link, i, weight })
    }
  }
  const overlaps = (a, b) => a.start <= b.end && b.start <= a.end
  for (const item of candidates) {
    const votes = new Map()
    for (const other of candidates) if (overlaps(item, other)) {
      votes.set(other.i, Math.max(votes.get(other.i) ?? 0, other.weight))
    }
    item.score = [...votes.values()].reduce((a, b) => a + b, 0)
  }
  const selected = []
  for (const item of candidates.sort((a, b) => b.score - a.score || b.weight - a.weight)) {
    if (!selected.some(link => overlaps(item, link))) selected.push({ start: item.start, end: item.end })
  }
  return selected
}

export function createRetriever(text, lexical, topics) {
  const terms = new Set(lexical.terms())
  const lines = text?.map(line => ` ${words(line).join(' ')} `)
  function matching(query, tokens, phrase) {
    const scores = lexical.lexicalScores(query, false)
    const needle = ` ${tokens.join(' ')} `
    const matches = lexical.matches?.(tokens, phrase) ?? (i => phrase
      ? lines[i].includes(needle) : tokens.every(t => lines[i].includes(` ${t} `)))
    for (let i = 0; i < scores.length; i++) if (scores[i] && !matches(i)) scores[i] = 0
    return rank(scores, false, 0)
  }
  return query => {
    const tokens = words(query)
    if (!tokens.length) return { rows: [], matches: [] }
    const exact = matching(query, tokens, true)
    if (exact.length && tokens.length > 1) return { rows: exact, matches: [], exact: true }
    if (!exact.length && tokens.length === 1 && /^[a-z]{4,}$/.test(tokens[0])) {
      const fixes = []
      for (const term of terms) {
        const score = rankWord(term, tokens[0])
        if (score) fixes.push({ term, score })
      }
      if (fixes.length) {
        const corrections = fixes.sort((a, b) => b.score - a.score).slice(0, 3).map(x => x.term)
        return { rows: lexical.bm25(corrections[0]), matches: [], corrections }
      }
    }
    const values = topics && query.length >= 3 && topics.semanticScores(query)
    const best = values ? rank(values, false, 0.70 * 127 ** 2) : []
    const matches = best.length && values[best[0]] >= 0.78 * 127 ** 2 ? best.slice(0, 3) : []
    const negative = /\b(?:not|no|never|without|cannot|(?:ai|are|ca|could|did|does|do|had|has|have|is|must|need|should|was|were|wo|would)n['’]?t)\b/i.test(query)
    const preview = !exact.length && !negative && matches.length > 0 && values[matches[0]] >= 0.86 * 127 ** 2 &&
      (matches.length === 1 || values[matches[0]] - values[matches[1]] >= 0.05 * 127 ** 2)
    if (exact.length) return { rows: exact, matches, exact: true }
    const rows = matching(query, tokens, false)
    const alternatives = !negative && !rows.length && !matches.length && tokens.length > 1
      ? [...new Set(tokens.filter(t => t.length >= 4 && terms.has(t)))].slice(-3) : []
    return { rows, matches, preview, alternatives }
  }
}
