import { compileBerean } from './berean.mjs'
import { publisherText } from './portable.mjs'

// Only the verified publisher release below is supported, not arbitrary XLSX uploads.
const bibleHash = '2ac3af1de52d4e68261cba91d85c320b7eadc6560e830d99e591767b8ff5ca96'
const workbookHash = '7de7a0d688bf4fc89d6087b12d94e47e091b5e3ac0146362da13819bbfd9ad6f'
const decoder = new TextDecoder()

async function digest(data) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

async function download(name, expected) {
  const response = await fetch(new URL(`../${name}`, self.location.href))
  if (!response.ok) throw Error(`Cannot download ${name}`)
  const bytes = await response.arrayBuffer()
  if (await digest(bytes) !== expected) throw Error(`Unexpected revision of ${name}`)
  return bytes
}

// The pinned workbook uses deflate with sizes in the local ZIP headers and
// plain shared strings. Inflate only the two XML members used by the index.
async function member(buffer, name) {
  const view = new DataView(buffer)
  let pos = 0
  while (view.getUint32(pos, true) === 0x04034b50) {
    const size = view.getUint32(pos + 18, true)
    const length = view.getUint16(pos + 26, true)
    const start = pos + 30 + length + view.getUint16(pos + 28, true)
    if (decoder.decode(new Uint8Array(buffer, pos + 30, length)) === name) {
      const stream = new Blob([new Uint8Array(buffer, start, size)]).stream()
      return new Response(stream.pipeThrough(new DecompressionStream('deflate-raw'))).text()
    }
    pos = start + size
  }
  throw Error(`Missing ${name}`)
}

async function readTopics(workbook) {
  const shared = await member(workbook, 'xl/sharedStrings.xml')
  const strings = Array.from(shared.matchAll(/<si><t(?:\s[^>]*)?(?:\/>|>([^<]*)<\/t>)<\/si>/g), match => match[1] ?? '')
  const sheet = await member(workbook, 'xl/worksheets/sheet1.xml')
  const rows = []
  let source
  for (const [, row] of sheet.matchAll(/<row [^>]*>(.*?)<\/row>/g)) {
    for (const [, column, attrs, value] of row.matchAll(/<c r="([BCE])\d+"([^>]*)><v>(\d+)<\/v>/g)) {
      const cell = attrs.includes('t="s"') ? strings[Number(value)] : value
      if (column === 'B' && cell) source = cell
      if (source !== 'Top') continue
      if (column === 'C') rows.push([cell, []])
      if (column === 'E') rows.at(-1)[1].push(cell)
    }
  }
  return rows
}

self.onmessage = async ({ data: manifest }) => {
  try {
    const [bible, workbook] = await Promise.all([
      download('bsb.txt', bibleHash), download('bsb_topical_index.xlsx', workbookHash),
    ])
    const start = performance.now()
    const names = manifest.names
    const scripture = publisherText(bible, names, bibleHash)
    const { refs } = scripture
    const { entries, rejected } = compileBerean(await readTopics(workbook), { books: names, refs })
    const hash = await digest(new TextEncoder().encode(JSON.stringify(entries)))
    if (hash !== manifest.entriesHash || rejected.length || refs.length !== 31086 || new Set(refs).size !== refs.length) {
      throw Error('The imported references do not match the verified collection')
    }
    self.postMessage({ scripture, entries, importMs: Math.round(performance.now() - start) })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
