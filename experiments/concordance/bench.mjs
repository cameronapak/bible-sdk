import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { benchmark } from './snapshots.mjs'

const full = readFileSync(process.argv[2], 'utf8')
const index = readFileSync(process.argv[3], 'utf8')
const wasm = process.argv[4] && readFileSync(process.argv[4])
const bytes = {}
for (const [key, value] of Object.entries({ full, index, wasm })) {
  if (value) bytes[key] = [Buffer.byteLength(value), gzipSync(value, { level: 9 }).length]
}
console.log(JSON.stringify({ bytes, ...benchmark(full, index, wasm) }))
