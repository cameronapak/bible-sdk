import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js/lib/zip-core-native.js'
import { scan } from './read.ts'

export async function openArchive(file: Blob) {
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false })
  const entries = await zip.getEntries()
  const width = Number(entries[0]?.filename.split('/')[0])
  const byName = new Map(entries.map(entry => [entry.filename, entry]))
  if (![1, 4, 16, 9999].includes(width) || byName.size !== entries.length) throw new Error('Invalid directory')
  async function bytes(name: string, limit: number) {
    const entry = byName.get(name)
    if (!entry || entry.directory || entry.encrypted || entry.uncompressedSize > limit) throw new Error('Invalid block')
    return entry.getData(new Uint8ArrayWriter(), { checkSignature: true })
  }
  async function chapter(id: string) {
    if (!/^[A-Z0-9]{3}\.[1-9][0-9]{0,3}$/.test(id)) throw new Error('Expected CODE.chapter')
    const [code, chapter] = id.split('.')
    const key = `${width}/${code}.${Math.ceil(Number(chapter) / width)}`
    if (!byName.has(key)) return []
    return scan(await bytes(key, 1 << 20), id, true)
  }
  return { chapter, bytes }
}

export async function openBible(file: Blob) {
  return (await openArchive(file)).chapter
}

if (import.meta.main) {
  const { openAsBlob } = await import('node:fs')
  try {
    if (process.argv.length < 4) throw new Error('Expected archive and CODE.chapter')
    const lookup = await openBible(await openAsBlob(process.argv[2]))
    for (const id of process.argv.slice(3)) {
      const rows = await lookup(id)
      if (!rows.length) { process.exitCode = 1; break }
      for (const row of rows) process.stdout.write(JSON.stringify(row) + '\n')
    }
  } catch (error) {
    console.error(error)
    process.exitCode = 2
  }
}
