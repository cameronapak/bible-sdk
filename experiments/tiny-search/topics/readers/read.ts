function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid reading export')
}

async function bytes(stream: ReadableStream<Uint8Array>, limit: number) {
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    check(size <= limit)
    chunks.push(chunk)
  }
  const data = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.length
  }
  return data
}

function positive(value: unknown, max = 9999): asserts value is number {
  check(typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= max)
}

function label(value: unknown): asserts value is string {
  check(typeof value === 'string' && value.isWellFormed() && /[^ ]/.test(value) && !/[\u0000-\u001f]/.test(value))
}

export async function read(stream: ReadableStream<Uint8Array>, query = '') {
  let raw = await bytes(stream, 64 << 20)
  if (raw[0] === 31 && raw[1] === 139) {
    check(raw.length <= 16 << 20)
    raw = await bytes(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')), 64 << 20)
  }
  return scan(raw, query, false)
}

export function scan(raw: Uint8Array, query: string, fragment: boolean) {
  check(raw.at(-1) === 10 && !raw.includes(13))
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let offset = 0
  function next(): unknown[] {
    const end = raw.indexOf(10, offset)
    check(end >= 0 && end - offset < 65536)
    const line = decoder.decode(raw.subarray(offset, end))
    offset = end + 1
    const row = JSON.parse(line, (_key: string, value: unknown, context?: { source?: string }) => {
      if (typeof value === 'number') check(context?.source === String(value))
      return value
    })
    check(Array.isArray(row))
    return row
  }
  const header = next()
  const rich = header[0] === 'pchapter'
  check(header.length === 10 && (rich || header[0] === 'pbible') && header[1] === 1)
  check(fragment ? rich && header[7] === 'fragment' && header[8] === 1 : header[7] === 'selection' || header[7] === 'all-books')
  header.slice(2, 8).forEach(label)
  const [, , , , , , , , books, units] = header
  positive(books, 1024)
  positive(units, 1000000)
  const rights = next()
  check(rights.length === 7 && rights[0] === 'rights')
  rights.forEach(label)
  const output: unknown[][] = [header, rights]
  const seen = new Set<string>()
  let total = 0
  let found = false
  const parts = query.split('.')
  if (query) {
    check(parts.length === (rich ? 2 : 3) && /^[A-Z0-9]{3}$/.test(parts[0]))
    for (const part of parts.slice(1)) check(/^[1-9][0-9]{0,3}$/.test(part))
  }
  const verse = Number(parts[2])
  while (seen.size < books) {
    const book = next()
    const [tag, code, name, count] = book
    label(code)
    label(name)
    positive(count, units)
    check(book.length === 4 && tag === 'book' && /^[A-Z0-9]{3}$/.test(code) && !seen.has(code))
    seen.add(code)
    if (!query || parts[0] === code) output.push(book)
    let previous = 0
    let last = 0
    for (let i = 0; i < count; i++) {
      const row = next()
      const [, chapter, first, end, value] = row
      positive(chapter)
      const id = `${code}.${chapter}`
      if (rich) {
        check(row.length === 3 && row[0] === 'chapter' && chapter > previous)
        check(first && typeof first === 'object' && 'number' in first && first.number === chapter)
        check('content' in first && Array.isArray(first.content) && 'footnotes' in first && Array.isArray(first.footnotes))
        if (!query || query === id) {
          output.push([id, 0, first])
          found = true
        }
      } else {
        check(row.length === 5 && row[0] === 'verse')
        positive(first)
        positive(end)
        label(value)
        check(first <= end && (chapter > previous || (chapter === previous && first > last)))
        last = end
        if (!query || (query === `${id}.${verse}` && first <= verse && verse <= end)) {
          output.push([`${id}.${first}`, end, value])
          found = true
        }
      }
      previous = chapter
      total++
    }
  }
  check(total === units && offset === raw.length)
  return found ? output : []
}

if (import.meta.main) {
  const { Readable } = await import('node:stream')
  try {
    const rows = await read(Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>, process.argv[2])
    if (!rows.length) process.exitCode = 1
    for (const row of rows) process.stdout.write(JSON.stringify(row) + '\n')
  } catch (error) {
    console.error(error)
    process.exitCode = 2
  }
}
