import { openArchive } from './readers/seek.ts'
import { verseText } from '../../../src/bsb-snapshot.ts'
import { readerId, releaseId } from './digest.mjs'
import { directoryFor } from './topics.mjs'

export async function openStream(file, expected, catalog) {
  if (file.size > 5_000_000) throw Error('Oversized release')
  const hash = await releaseId(file)
  const reader = await readerId(catalog)
  if (!expected.some(pin => pin?.hash === hash && pin.reader === reader)) throw Error('Unrecognized ZIP release')
  const archive = await openArchive(file)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const metadata = await archive.bytes('search.json', 2_000_000)
  const meta = JSON.parse(decoder.decode(metadata))
  metadata.buffer.transfer?.(0)
  if (meta.format !== 2 || meta.workbook !== catalog.sha256 || meta.model !== catalog.model.weights.hash) throw Error('Incompatible search release')
  const { refs, names, revision, titles, dictionary } = meta
  const vectors = new Int8Array((await archive.bytes('titles.i8', 500_000)).buffer)
  if (vectors.length !== titles.length * 64) throw Error('Invalid title vectors')
  const index = { dictionary, vectors, count: refs.length, data: await archive.bytes('tokens.u16', 2_000_000) }
  const recent = new Map()
  async function readChapter(id) {
    // Only this hash-pinned BSB layout has consecutive, four-chapter groups.
    // Decode the selected line without materializing three unrelated chapters.
    const [code, number] = id.split('.')
    const block = await archive.bytes(`4/${code}.${Math.ceil(number / 4)}`, 65536)
    const lines = decoder.decode(block).split('\n')
    const header = JSON.parse(lines[0]), book = JSON.parse(lines[2])
    const row = JSON.parse(lines[3 + (number - 1) % 4])
    if (header[3] !== revision || book[1] !== code || row[0] !== 'chapter' || row[1] !== Number(number) ||
        row[2].number !== row[1]) throw Error('Mismatched chapter')
    const verses = new Map()
    for (const part of row[2].content) {
      if (part.type === 'verse') verses.set(`${id}.${part.number}`, verseText(part.content))
    }
    return verses
  }
  async function page(links) {
    const text = Object.create(null)
    for (const { start, end } of links) {
      let i = start
      while (i <= end) {
        const id = refs[i].slice(0, refs[i].lastIndexOf('.'))
        if (!recent.has(id)) {
          if (recent.size >= 8) recent.delete(recent.keys().next().value)
          recent.set(id, readChapter(id))
        }
        const verses = await recent.get(id)
        while (i > 0 && refs[i - 1].startsWith(id + '.')) i--
        while (refs[i]?.startsWith(id + '.')) {
          if (!verses.has(refs[i])) throw Error('Missing verse')
          text[i] = verses.get(refs[i])
          i++
        }
      }
    }
    return { refs, names, text }
  }
  return { hash, file, channel: 'stream', source: 'https://bible.helloao.org/docs/', directory: directoryFor(titles, true), index,
    scripture: { refs, names, revision, page } }
}
