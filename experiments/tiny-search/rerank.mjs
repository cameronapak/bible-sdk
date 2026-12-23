import { rank, words } from './tiny.mjs'

export const features = ['keyword', 'neighborKeyword', 'phrase', 'semantic', 'neighborSemantic']

// No headings, references, book names or absolute positions enter the model.
export function candidates(engine, refs, text, query, useVectors) {
  const tokens = words(query)
  if (!tokens.length) return []
  const phrase = ` ${tokens.join(' ')} `
  const literal = i => tokens.length >= 2 && ` ${words(text[i]).join(' ')} `.includes(phrase)
  const lexical = engine.lexicalScores(query, true)
  const first = rank(lexical, false, 0)
  const max = lexical[first[0]] || 1
  const semantic = useVectors && engine.semanticScores(query)
  const ids = new Set(first)
  if (semantic) for (const i of rank(semantic)) ids.add(i)
  return Array.from(ids, i => {
    const chapter = refs[i].slice(0, refs[i].lastIndexOf('.') + 1)
    const neighbors = [i - 2, i - 1, i + 1, i + 2].filter(j => refs[j]?.startsWith(chapter))
    const mean = scores => neighbors.reduce((sum, j) => sum + scores[j], 0) / (neighbors.length || 1)
    const x = [lexical[i] / max, mean(lexical) / max, Number(literal(i))]
    if (useVectors) x.push(semantic ? semantic[i] / 16129 : 0, semantic ? mean(semantic) / 16129 : 0)
    return { i, x }
  })
}

export function predict(rows, weights) {
  return rows.map(({ i, x }) => ({ i, score: x.reduce((sum, v, k) => sum + v * weights[k], 0) }))
    .sort((a, b) => b.score - a.score).slice(0, 10).map(r => r.i)
}

// If the leading lexical verse contains the entire phrase, keep the whole
// lexical list. Otherwise let the learned model combine the signals.
export function protect(rows) {
  return rows[0]?.x[0] === 1 && rows[0].x[2] === 1
}

// A remembered phrase can omit intervening words. Protect the first hit
// only when it contains every query word and at least two distinct terms.
export function covers(rows, text, query) {
  if (!rows.length) return false
  const terms = new Set(words(query))
  const found = new Set(words(text[rows[0].i]))
  return terms.size >= 2 && [...terms].every(w => found.has(w))
}
