import { createScriptureClient } from '../../../src/data'
import { fetchCatalog, installBooks, loadSnapshot, removeBooks } from '../../../src/offline-library'
import { snapshotProvider } from '../../../src/offline-reader'
import { buildBSBIndex } from '../../../src/bsb-snapshot'
import { createLookup } from '../../../src/local-index'
import { bloodIndex } from './engine.mjs'

const url = `${import.meta.env.BASE_URL}catalog.json`
const changes = new BroadcastChannel('bible-sdk-studio')
let active, download

function open(snapshot) {
  if (!snapshot) return null
  const source = { translation: snapshot.catalog.translation, books: snapshot.books }
  const { index, text } = buildBSBIndex(source, true)
  const reader = snapshotProvider(snapshot)
  return { source, text, generation: snapshot.generation, catalog: snapshot.catalog, client: createScriptureClient(reader), provider: reader.provider,
    lookup: createLookup(index), refs: index.refs, installed: source.books.map(book => book.id) }
}

async function compare(source) {
  const response = await fetch(`${import.meta.env.BASE_URL}reader.wasm`)
  if (!response.ok) throw Error('Could not download the Blood module. Reconnect and try again.')
  const bytes = await response.arrayBuffer()
  const module = await WebAssembly.compile(bytes)
  const start = performance.now()
  const js = buildBSBIndex(source, true)
  const middle = performance.now()
  const wasm = bloodIndex(source, module)
  const end = performance.now()
  if (JSON.stringify(js.index.postings) !== JSON.stringify(wasm)) throw Error('The indexes disagree.')
  postMessage({ type: 'compare', typescript: middle - start, blood: end - middle, bytes: bytes.byteLength })
}

async function run({ type, books, passageId, id, query, fuzzy, offset = 0 }) {
  if (type === 'compare') return compare(active.source)
  if (type === 'read') {
    const passage = await active.client.getPassage({ passageId, includeNotes: true })
    const { html } = await active.provider.getPassage('BSB', passageId)
    return postMessage({ type, passage: { ...passage, html } })
  }
  if (type === 'search') {
    if (!active) return
    const start = performance.now()
    const { rows, matches } = active.lookup.search(query, fuzzy)
    const corrections = [...matches].filter(([, hit]) => hit.score < 5).sort((a, b) => b[1].score - a[1].score)
      .slice(0, 4).map(([word, hit]) => query.replace(/[a-z0-9]+/gi, token => token.toLowerCase() === hit.term ? word : token))
    const items = rows.slice(offset, offset + 20).map(i => ({ passageId: active.refs[i], reference: active.lookup.names[i], text: active.text[i] }))
    return postMessage({ type, id, query, total: rows.length, offset, items, corrections, words: [...matches.keys()], ms: performance.now() - start })
  }
  let catalog = active?.catalog ?? INITIAL_CATALOG
  let updates = []
  let metadataChanged = false
  if (type === 'check') {
    const latest = await fetchCatalog(url)
    metadataChanged = !!active && latest.revision !== catalog.revision
    if (!active) catalog = latest
    else updates = active.installed.filter(id => {
      const next = latest.books.find(book => book.id === id)
      if (!next) throw Error(`The new catalog no longer includes ${id}. Your library is unchanged.`)
      return next.hash !== catalog.books.find(book => book.id === id).hash
    })
  } else {
    if (type === 'open') active = open(await loadSnapshot())
    else {
      download = new AbortController()
      active = open(type === 'remove' ? await removeBooks(books) : await installBooks(url, type === 'update' ? 'update' : books, {
        signal: download.signal, onProgress: (completed, total) => postMessage({ type: 'progress', completed, total }),
      }))
      changes.postMessage('refresh')
    }
    catalog = active?.catalog ?? INITIAL_CATALOG
  }
  postMessage({ type: 'state', catalog, installed: active?.installed ?? [], revision: active?.catalog.revision ?? null,
    generation: active?.generation, metadataChanged, updates })
}

async function handle(data) {
  if (data.type === 'cancel') return download?.abort()
  try { await run(data) }
  catch (error) {
    const message = download?.signal.aborted ? 'Download cancelled.'
      : error.message === 'Failed to fetch' ? 'Could not reach the file host. Check your connection and try again.'
      : error.message
    postMessage({ type: 'error', id: data.id, message })
  }
  finally { if (data.type !== 'search') download = null }
}
self.onmessage = event => handle(event.data)
changes.onmessage = () => postMessage({ type: 'refresh' })
