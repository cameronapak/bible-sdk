import { buildBSBIndex } from '../../src/bsb-snapshot.ts'
import { benchmark, check, modes, open } from './snapshots.mjs'

export async function load() {
  const [full, index, wasm] = await Promise.all([
    fetch('full.json').then(r => r.text()), fetch('index.json').then(r => r.text()),
    fetch('search.wasm').then(r => r.arrayBuffer()),
  ])
  return { full, index, wasm }
}

export function run({ full, index, wasm }) {
  return benchmark(full, index, wasm)
}

// Run in a fresh tab with the input already resident, excluding input strings from the delta.
export function memory(mode, { full, index }) {
  gc()
  const before = performance.memory.usedJSHeapSize
  const start = performance.now()
  globalThis.reader = open(mode, mode === 'prebuilt' ? index : full)
  const elapsed = performance.now() - start
  gc()
  return { mode, elapsed, retained: performance.memory.usedJSHeapSize - before }
}

async function digest(json) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json))
  return new Uint8Array(hash).toHex()
}

function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bsb-benchmark', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('active')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// One durable resource per mode. Derived search structures are rebuilt on reopen.
async function swap(db, mode, json, expected, interrupt = false) {
  check(await digest(json) === expected, 'Mixed or incomplete download')
  const next = open(mode, json)
  await new Promise((resolve, reject) => {
    const tx = db.transaction('active', 'readwrite')
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error ?? Error('Interrupted write'))
    const write = tx.objectStore('active').put({ json, expected }, mode)
    if (interrupt) write.onsuccess = () => tx.abort()
  })
  return next
}

async function restore(db, mode) {
  const { json, expected } = await new Promise((resolve, reject) => {
    const read = db.transaction('active').objectStore('active').get(mode)
    read.onsuccess = () => resolve(read.result)
    read.onerror = () => reject(read.error)
  })
  check(await digest(json) === expected, 'Corrupt stored data')
  return open(mode, json)
}

function verify(reader, revised) {
  const has = term => reader.search(term).some(i => reader.index.refs[i] === 'JHN.11.35')
  check(has('jesus wept') === !revised && has('jesus cried') === revised, 'Stale search')
  if (reader.source) {
    const chapter = reader.source.books.find(b => b.id === 'JHN').chapters[10].chapter
    const verse = chapter.content.find(v => v.type === 'verse' && v.number === 35)
    check(verse.content[0] === (revised ? 'Jesus cried.' : 'Jesus wept.'), 'Stale text')
  }
}

export async function updates({ full, index }) {
  // Synthetic edit only in this dedicated test database. Deliberately leave upstream SHA unchanged.
  const copy = JSON.parse(full)
  const john = copy.books.find(b => b.id === 'JHN').chapters[10].chapter
  const verse = john.content.find(v => v.type === 'verse' && v.number === 35)
  check(verse.content[0] === 'Jesus wept.', 'Fixture changed')
  verse.content = ['Jesus cried.']
  const changed = JSON.stringify(copy)
  const changedIndex = JSON.stringify(buildBSBIndex(copy).index)
  const db = await connect()
  const results = {}
  try {
    for (const mode of modes) {
      const old = mode === 'prebuilt' ? index : full
      const next = mode === 'prebuilt' ? changedIndex : changed
      const expected = await digest(next)
      const original = await swap(db, mode, old, await digest(old))
      for (const [input, reason] of [[old, 'Mixed or incomplete download'],
        [next.slice(0, -10), 'Mixed or incomplete download'], [next, 'Interrupted write']]) {
        let failure
        try { await swap(db, mode, input, expected, input === next) } catch (error) { failure = error.message }
        check(failure === reason, `Expected ${reason}, got ${failure}`)
        verify(await restore(db, mode), false)
      }
      const start = performance.now()
      const active = await swap(db, mode, next, expected)
      results[mode] = performance.now() - start
      check(original.index.revision === active.index.revision, 'Expected unchanged upstream label')
      verify(original, false)
      verify(active, true)
    }
  } finally { db.close() }
  return results
}

export async function reopen() {
  const db = await connect()
  const results = {}
  try {
    for (const mode of modes) {
      const start = performance.now()
      const reader = await restore(db, mode)
      results[mode] = performance.now() - start
      verify(reader, true)
    }
  } finally { db.close() }
  return results
}
