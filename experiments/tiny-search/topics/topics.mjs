export const normalize = title => title.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

// Only offer a shortcut for a whole, explicitly listed search. Never infer a
// personal situation from a fragment. Other titles require opening the directory.
const shortcuts = new Set([
  'be still', 'doubt', 'first love', 'faith', 'faith and works', 'forgiveness', 'friendship', 'generosity',
  'grace', 'gratitude', 'gods promises', 'hope', 'hospitality', 'joy', 'kindness', 'love', 'love your enemies',
  'mercy', 'patience', 'peace', 'prayer', 'sabbath', 'storms', 'trust', 'wisdom', 'work',
])

export function openTopics(manifest, scripture, entries) {
  const berean = manifest.format === 2
  if ((!berean && manifest.format !== 1) || manifest.edition !== 'BSB' || !manifest.revision || manifest.revision !== scripture.revision) {
    throw Error('Topic index needs a matching BSB snapshot')
  }
  const positions = new Map(scripture.refs.map((id, i) => [id, i]))
  const topics = new Map()
  for (const [title, passages] of entries) {
    const key = normalize(title)
    if (!key || !passages.length) throw Error('Empty topic')
    if (!topics.has(key)) topics.set(key, { title: title.trim(), key, links: [] })
    for (const [a, b, score] of passages) {
      const start = positions.get(a), end = positions.get(b)
      if (start === undefined || end === undefined || end < start || a.split('.')[0] !== b.split('.')[0] ||
        (berean ? score !== undefined : !Number.isInteger(score) || score < 0 || score > 100)) throw Error('Invalid topic link')
      topics.get(key).links.push(berean ? { start, end } : { start, end, score })
    }
  }
  const titles = [...topics.values()].sort((a, b) => a.key.localeCompare(b.key, 'en'))
  return directoryFor(titles, berean)
}

export function directoryFor(titles, berean) {
  const topics = new Map(titles.map(t => [t.key, t]))
  return {
    size: titles.length,
    titles,
    shortcut(query) {
      if (/[^a-zA-Z ’']/.test(query)) return undefined
      const key = normalize(query)
      return shortcuts.has(key) ? topics.get(key) : undefined
    },
    browse(query) {
      const key = normalize(query)
      if (!key) return []
      return titles.filter(topic => ` ${topic.key}`.includes(` ${key}`))
        .sort((a, b) => Number(b.key === key) - Number(a.key === key) || a.key.length - b.key.length)
    },
    passages(topic) {
      if (berean) return topic.links
      const selected = []
      for (const link of topic.links.toSorted((a, b) => b.score - a.score || a.start - b.start || b.end - a.end)) {
        if (!selected.some(other => link.start <= other.end && other.start <= link.end)) selected.push(link)
      }
      return selected
    },
  }
}
