export function compileBerean(rows, index) {
  const codes = new Map(Object.entries(index.books).map(([code, name]) => [name, code]))
  const positions = new Map(index.refs.map((id, i) => [id, i]))
  const entries = [], rejected = [], seen = new Set()
  let count = 0
  for (const [title, references] of rows) {
    if (!title.trim() || seen.has(title)) throw Error(`Invalid title: ${title}`)
    seen.add(title)
    const links = []
    for (const ref of references) {
      const match = /^(.+) (\d+):(\d+(?:–\d+)?(?:, \d+(?:–\d+)?)*)$/.exec(ref)
      if (!match || !codes.has(match[1])) throw Error(`Unrecognized reference: ${ref}`)
      const prefix = `${codes.get(match[1])}.${match[2]}.`
      let last = 0
      for (const part of match[3].split(', ')) {
        count++
        const [first, final = first] = part.split('–').map(Number)
        const a = prefix + first, b = prefix + final
        if (!positions.has(a) || !positions.has(b)) {
          rejected.push({ title, ref, part, reason: 'Missing BSB endpoint' })
          continue
        }
        if (positions.get(a) > positions.get(b)) throw Error(`Reversed range: ${ref}`)
        if (last && last + 1 === first) links.at(-1)[1] = b
        else links.push([a, b])
        last = final
      }
    }
    if (links.length) entries.push([title, links])
  }
  if (!entries.length) throw Error('No compatible Berean topics')
  return { entries, rejected, count }
}
