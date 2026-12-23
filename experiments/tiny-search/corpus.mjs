import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { readBSB } from '../../src/bsb-snapshot.ts'

const source = new URL('../concordance/studio/bsb.json.gz', import.meta.url)
const { index, text } = readBSB(JSON.parse(gunzipSync(readFileSync(source))), () => {})
console.log(index.credit, index.revision)
writeFileSync(process.argv[2], JSON.stringify([index.refs, text]))
