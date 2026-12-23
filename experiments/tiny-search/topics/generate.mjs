import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { resolveBookAlias } from 'grab-bcv'
import { readBSB } from '../../../src/bsb-snapshot.ts'
import { compileBerean } from './berean.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const encode = value => gzipSync(JSON.stringify(value), { level: 9 })
const aliases = new Map()
function verse(id) {
  if (!/^[1-4]?[A-Za-z]+\.[1-9]\d{0,2}\.[1-9]\d{0,2}$/.test(id)) throw Error(`Invalid OSIS ID: ${id}`)
  const [book, chapter, number] = id.split('.')
  if (!aliases.has(book)) aliases.set(book, resolveBookAlias(book))
  const code = aliases.get(book)
  if (!code) throw Error(`Unknown book: ${book}`)
  return `${code}.${chapter}.${number}`
}

// Resolve endpoints against this edition. Never transfer a spreadsheet ordinal
// or substitute the next available verse when an endpoint is absent.
export function compileTopics(source, index) {
  const [header, ...lines] = source.trimEnd().split(/\r?\n/)
  const date = /^Topic\tOSIS\tQuality Score \(based on percentage of votes for the passage\)\t# Generated (\d{4}-\d\d-\d\d)\. CC-BY License: www.openbible.info\/topics$/.exec(header)?.[1]
  if (!date || !lines.length) throw Error('Unrecognized OpenBible.info export')
  const positions = new Map(index.refs.map((ref, i) => [ref, i]))
  const books = new Map(), rejected = [], seen = new Set()
  for (const line of lines) {
    const [title, osis, score, extra] = line.split('\t')
    if (!title.trim() || title.length > 200 || extra !== undefined || !/^(?:100|[1-9]?\d)$/.test(score)) throw Error(`Invalid topic row: ${line}`)
    const parts = osis.split('-').map(verse)
    const [start, end = start] = parts
    const book = start.split('.')[0]
    if (parts.length > 2 || !end.startsWith(book + '.')) throw Error(`Invalid range: ${osis}`)
    const key = `${title}\t${start}\t${end}`
    if (seen.has(key)) throw Error(`Duplicate: ${key}`)
    seen.add(key)
    if (!positions.has(start) || !positions.has(end)) {
      rejected.push({ title, osis, reason: 'Missing BSB endpoint' })
      continue
    }
    if (positions.get(start) > positions.get(end)) throw Error(`Reversed range: ${osis}`)
    if (!books.has(book)) books.set(book, new Map())
    const topics = books.get(book)
    if (!topics.has(title)) topics.set(title, [])
    topics.get(title).push([start, end, Number(score)])
  }
  if (!books.size) throw Error('No compatible references')
  const manifest = {
    format: 1, generator: 1, edition: index.edition, revision: index.revision, language: 'en',
    source: 'OpenBible.info', url: 'https://www.openbible.info/topics/',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    changes: 'Converted OSIS references to BSB passage endpoints, excluded missing endpoints and grouped by book.',
    date, sha256: hash(source), rows: lines.length, excluded: rejected.length,
  }
  return { manifest, books, rejected }
}

export function generate(source, directory, modelDir) {
  const snapshot = new URL('../../concordance/studio/bsb.json.gz', import.meta.url)
  const { index, text } = readBSB(JSON.parse(gunzipSync(readFileSync(snapshot))), () => {})
  mkdirSync(directory, { recursive: true })
  function store(data) {
    const bytes = Buffer.isBuffer(data) ? gzipSync(data, { level: 9 }) : encode(data), digest = hash(bytes)
    writeFileSync(join(directory, `${digest}.gz`), bytes)
    return { hash: digest, bytes: bytes.length }
  }
  let entries, manifest, rejected
  if (modelDir) {
    const script = fileURLToPath(new URL('berean.py', import.meta.url))
    const rows = JSON.parse(execFileSync('python3', [script, source], { maxBuffer: 4_000_000 }))
    const data = compileBerean(rows, index)
    const compact = existsSync(join(modelDir, 'ship.bin'))
    entries = data.entries
    rejected = data.rejected
    manifest = {
      format: 2, generator: 1, edition: index.edition, revision: index.revision, language: 'en',
      source: 'Berean Bible Index · Top', url: 'https://bereanbible.com/', license: 'https://berean.bible/terms.htm',
      names: index.books, entriesHash: hash(JSON.stringify(entries)),
      sha256: hash(readFileSync(source)), rows: data.count, excluded: rejected.length,
      model: { name: compact ? 'minishlab/potion-base-8M' : 'minishlab/potion-base-2M', bits: compact ? 3 : 4,
        license: './POTION.txt', vocabulary: store(readFileSync(join(modelDir, 'words.txt'))),
        weights: store(readFileSync(join(modelDir, compact ? 'ship.bin' : 'potion.q4'))) },
    }
  } else {
    const data = compileTopics(source, index)
    manifest = data.manifest
    rejected = data.rejected
    entries = [...data.books].flatMap(([, topics]) => [...topics])
    manifest.books = Object.fromEntries([...data.books].map(([id, topics]) => [id, store([...topics])]))
  }
  manifest.all = store(entries)
  manifest.links = entries.reduce((sum, [, links]) => sum + links.length, 0)
  manifest.topics = new Set(entries.map(([title]) => title)).size
  manifest.scripture = store({ revision: index.revision, refs: index.refs, text, names: index.books, credit: index.credit })
  writeFileSync(join(directory, 'excluded.json'), JSON.stringify(rejected, null, 2))
  const path = join(directory, 'topics.json')
  writeFileSync(`${path}.tmp`, JSON.stringify(manifest, null, 2))
  renameSync(`${path}.tmp`, path)
  return manifest
}

if (import.meta.main) {
  const manifest = generate(readFileSync(process.argv[2], 'utf8'), process.argv[3])
  console.log(manifest.date, manifest.topics, 'topics;', manifest.rows - manifest.excluded, 'links;', manifest.excluded, 'excluded;', manifest.all.bytes, 'bytes')
}
