export function serialize(manifest, scripture, entries, channel) {
  return JSON.stringify({ format: 'berean-preview-1', edition: 'BSB', credit: 'Berean Standard Bible · Public domain',
    source: channel === 'berean' ? 'https://berean.bible/downloads.htm' : 'https://bible.helloao.org/docs/',
    workbook: manifest.sha256, collection: manifest.source, scripture, entries })
}

export async function compress(json) {
  return new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

// Hash the uncompressed bytes: browsers and Node can emit different gzip streams.
// Only trust hashes from the reader, its saved release or its same-origin catalog.
export async function openFile(file, releases) {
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
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')
  const channel = Object.keys(releases).find(key => releases[key] === hash)
  if (!channel) throw Error('Unrecognized Bible release')
  const snapshot = JSON.parse(new TextDecoder().decode(data))
  const source = channel === 'berean' ? 'https://berean.bible/downloads.htm' : 'https://bible.helloao.org/docs/'
  if (snapshot.format !== 'berean-preview-1' || snapshot.edition !== 'BSB' ||
      (channel !== 'saved' && snapshot.source !== source) || !snapshot.scripture.revision ||
      !snapshot.entries.length || !snapshot.scripture.refs.length || snapshot.scripture.refs.length !== snapshot.scripture.text.length) {
    throw Error('Unsupported Bible file')
  }
  return { ...snapshot, hash, channel, file }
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
