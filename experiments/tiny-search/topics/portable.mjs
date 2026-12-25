import { digest } from './digest.mjs'

export const topicCredit = 'Topic links adapted to this edition from the Berean Bible Index (https://bereanbible.com/bsb_topical_index.xlsx), which credits Torrey, Nave, BibleHub and OpenBible.info Topical Bible (https://www.openbible.info/topics/, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/).'

export function serialize(manifest, scripture, entries, channel) {
  return JSON.stringify({ format: 'berean-preview-1', edition: 'BSB', credit: 'Berean Standard Bible · Public domain',
    source: channel === 'berean' ? 'https://berean.bible/downloads.htm' : 'https://bible.helloao.org/docs/',
    workbook: manifest.sha256, collection: manifest.source, scripture, entries, topicCredit })
}

export async function compress(json) {
  return new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

const storage = 'bsb-library-v1', key = './installed-bible-v2'

// Legacy tabs can still write the old key without taking our lock.
export async function installedFile(caches) {
  return await caches.match(key, { cacheName: storage }) ?? caches.match('./installed-bible', { cacheName: storage })
}

export async function saveFile(caches, { file, hash, channel }, reader, previous) {
  // CacheStorage has no compare-and-put. Two tabs can finish indexing in either order.
  return navigator.locks.request(storage, async () => {
    const saved = await installedFile(caches)
    if (saved?.headers.get('X-Hash') !== previous?.hash || saved?.headers.get('X-Source') !== previous?.channel ||
        saved?.headers.get('X-Reader') !== previous?.reader) {
      throw new DOMException('Installation changed', 'InvalidStateError')
    }
    // Registration can succeed with a newer reader than the page that verified this file.
    const shell = (await caches.keys()).find(name => name.startsWith(`bsb-shell-${reader}-`))
    const manifest = shell && await caches.match('./shell.json', { cacheName: shell })
    const paths = manifest && await manifest.json()
    if (!paths?.length || !(await Promise.all(paths.map(path => caches.match(path, { cacheName: shell })))).every(Boolean)) {
      throw new DOMException('Matching reader unavailable', 'InvalidStateError')
    }
    const cache = await caches.open(storage)
    await cache.put(key, new Response(file, { headers: { 'X-Hash': hash, 'X-Source': channel, 'X-Reader': reader } }))
  })
}

// Hash the uncompressed bytes: browsers and Node can emit different gzip streams.
// Only trust hashes from the reader, its saved release or its same-origin catalog.
export async function openFile(file, releases, installed) {
  if (file.size > 2_000_000) throw Error('File too large')
  const chunks = []
  let length = 0
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 6_000_000) {
      await reader.cancel()
      throw Error('Snapshot too large')
    }
    chunks.push(value)
  }
  const data = await new Blob(chunks).arrayBuffer()
  const hash = await digest(data)
  const channel = ['ao', 'berean'].find(key => releases[key] === hash || releases.previous?.[key] === hash ||
    (installed?.channel === key && (installed.hash === hash || installed.downloadHash === hash)))
  if (!channel) throw Error('Unrecognized Bible release')
  const snapshot = JSON.parse(new TextDecoder().decode(data))
  const source = channel === 'berean' ? 'https://berean.bible/downloads.htm' : 'https://bible.helloao.org/docs/'
  if (snapshot.format !== 'berean-preview-1' || snapshot.edition !== 'BSB' ||
      snapshot.source !== source || !snapshot.scripture.revision ||
      !snapshot.entries.length || !snapshot.scripture.refs.length || snapshot.scripture.refs.length !== snapshot.scripture.text.length) {
    throw Error('Unsupported Bible file')
  }
  // Keep the original bytes and digest paired for storage, but never export an uncredited copy.
  const credited = snapshot.topicCredit ? null : new TextEncoder().encode(JSON.stringify({ ...snapshot, topicCredit }))
  const download = credited ? await compress(credited) : file
  const downloadHash = credited ? await digest(credited) : hash
  return { ...snapshot, hash, channel, file, download, downloadHash }
}

export function publisherText(bytes, names, revision) {
  const codes = new Map(Object.entries(names).map(([code, name]) => [name, code]))
  const refs = [], text = []
  for (const line of new TextDecoder().decode(bytes).trimEnd().split(/\r?\n/).slice(3)) {
    const [ref, verse] = line.split('\t')
    if (verse === '') continue
    const [, book, chapter, number] = /^(.+) (\d+):(\d+)$/.exec(ref)
    if (!codes.has(book) || !verse) throw Error(`Unrecognized verse: ${ref}`)
    refs.push(`${codes.get(book)}.${chapter}.${number}`)
    text.push(verse)
  }
  return { refs, text, names, revision }
}
