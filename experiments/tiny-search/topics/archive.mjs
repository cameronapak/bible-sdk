import { ZipWriter, Uint8ArrayWriter, Uint8ArrayReader } from '@zip.js/zip.js/lib/zip-core-native.js'
import { encodeVerses } from './compact.mjs'

export async function packSearch(source, scripture, titles, workbook, model, vectors) {
  const { revision, refs, names, text, credit } = scripture
  if (source.translation.sha256 !== revision) throw Error('Wrong chapter revision')
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false, extendedTimestamp: false,
    lastModDate: new Date(2000, 0, 1), dataDescriptor: false })
  const encode = s => new TextEncoder().encode(s)
  const add = (path, bytes) => zip.add(path, new Uint8ArrayReader(bytes))
  const url = 'https://bible.helloao.org/api/BSB/complete.json'
  for (const { id, name, chapters } of source.books) {
    for (let i = 0; i < chapters.length; i += 4) {
      const group = chapters.slice(i, i + 4)
      const rows = [
        ['pchapter', 1, url, revision, 'en', 'ltr', 'edition-specific', 'fragment', 1, group.length],
        ['rights', url, 'public-domain', 'public-domain', credit, 'Public domain', 'Chapter data only. No audio or navigation links.'],
        ['book', id, name, group.length],
      ]
      for (const { chapter } of group) {
        if (chapter.number !== i + rows.length - 2) throw Error('Unexpected BSB chapter order')
        rows.push(['chapter', chapter.number, chapter])
      }
      await add(`4/${id}.${i / 4 + 1}`, encode(rows.map(r => JSON.stringify(r) + '\n').join('')))
    }
  }
  const { dictionary, data } = encodeVerses(text)
  await add('search.json', encode(JSON.stringify({ format: 2, revision, workbook, model, names, refs, titles, dictionary })))
  await add('titles.i8', new Uint8Array(vectors.buffer, vectors.byteOffset, vectors.byteLength))
  await add('tokens.u16', data)
  return zip.close(encode('Berean Standard Bible via AO Lab (public domain). Topic links adapted to this edition from the Berean Bible Index (https://bereanbible.com/bsb_topical_index.xlsx), which credits Torrey, Nave, BibleHub and OpenBible.info Topical Bible (https://www.openbible.info/topics/, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/).'))
}
