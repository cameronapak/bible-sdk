import { prepare } from './engine.mjs'

let active, pending, wasm
const db = new Promise((resolve, reject) => {
  const request = indexedDB.open('concordance-offline-v1', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('downloads')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

async function storage(value) {
  const connection = await db
  return new Promise((resolve, reject) => {
    const tx = connection.transaction('downloads', value === undefined ? 'readonly' : 'readwrite')
    const store = tx.objectStore('downloads')
    const request = value === undefined ? store.get('active') : value === null ? store.delete('active') : store.put(value, 'active')
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error ?? Error('Storage unavailable'))
  })
}

async function download(key, signal) {
  const catalog = await (await fetch('catalog.json', { signal })).json()
  const { bytes, hash } = catalog[key]
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid catalog')
  const response = await fetch(`${hash}.gz`, { signal })
  if (!response.ok) throw Error('Download unavailable')
  const stream = response.body.getReader()
  const data = new Uint8Array(bytes)
  let offset = 0
  for (;;) {
    const { done, value } = await stream.read()
    if (done) break
    data.set(value, offset)
    offset += value.length
    postMessage({ progress: offset / bytes })
  }
  if (offset !== bytes) throw Error('Incomplete download')
  return { data, hash, key }
}

async function install({ key, engine }) {
  const controller = new AbortController()
  pending = controller
  const pack = key ? await download(key, controller.signal) : await storage()
  if (!pack) return postMessage({ empty: true })
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', pack.data))
  if (Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') !== pack.hash) throw Error('File verification failed')
  const stream = new Blob([pack.data]).stream().pipeThrough(new DecompressionStream('gzip'))
  const source = await new Response(stream).json()
  if (pack.key !== 'all' && (source.books.length !== 1 || source.books[0].id !== pack.key)) throw Error('Unexpected book')
  if (engine === 'Blood') wasm ??= await WebAssembly.compile(await (await fetch('search.wasm')).arrayBuffer())
  const start = performance.now()
  const reader = prepare(source, engine === 'Blood' ? wasm : undefined)
  const ms = performance.now() - start
  controller.signal.throwIfAborted()
  if (key) await storage(pack)
  const books = source.books.map(book => ({ id: book.id, name: book.name, chapters: book.chapters.map(c => c.chapter.number) }))
  const rows = new Map(reader.index.refs.map((id, i) => [id, i]))
  active = { ...reader, source, rows }
  postMessage({ ready: { key: pack.key, hash: pack.hash, engine, ms, books, count: reader.text.length,
    credit: source.translation.licenseNotice || source.translation.name } })
}

function chapter(id) {
  const [book, chapter] = id.split('.')
  const item = active.source.books.find(b => b.id === book).chapters.find(c => c.chapter.number === Number(chapter)).chapter
  const lines = []
  for (const part of item.content) {
    if (part.type === 'heading' || part.type === 'hebrew_subtitle') {
      lines.push({ heading: part.content.map(p => typeof p === 'string' ? p : p.text).filter(Boolean).join(' ') })
    } else if (part.type === 'verse') {
      const ref = `${book}.${chapter}.${part.number}`
      lines.push({ ref, number: part.number, text: active.text[active.rows.get(ref)] })
    }
  }
  postMessage({ id, lines, notes: item.footnotes ?? [] })
}

self.onmessage = async ({ data }) => {
  try {
    if (data.cancel) return pending?.abort()
    if (data.remove) {
      await storage(null)
      active = null
      postMessage({ empty: true })
    } else if (data.engine) {
      try { await install(data) } finally { pending = null }
    } else if (data.id) chapter(data.id)
    else {
      const start = performance.now()
      const { rows } = active.search(data.query)
      const results = rows.slice(data.offset, data.offset + 20).map(i => ({ id: active.index.refs[i], name: active.names[i], text: active.text[i] }))
      postMessage({ results, query: data.query, total: rows.length, offset: data.offset, ms: performance.now() - start })
    }
  } catch (error) {
    postMessage({ error: error.name === 'AbortError' ? 'Download canceled.' : `${error.message}. Try again or reconnect.` })
  }
}
