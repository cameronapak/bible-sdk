import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { readBSB } from '../../../../src/bsb-snapshot.ts'

const source = JSON.parse(gunzipSync(readFileSync('../../../concordance/studio/bsb.json.gz')))
const { index, text } = readBSB(source, () => {})
const url = 'https://bible.helloao.org/api/BSB/complete.json'
const lines = rows => rows.map(row => JSON.stringify(row) + '\n').join('')
const commands = [['node', 'read.ts'], ['python3', 'native.py']]
function compare(input, query = '', status = 0) {
  let result
  for (const [cmd, file] of commands) {
    const p = spawnSync(cmd, [file, query], { input, maxBuffer: 64 << 20, encoding: 'utf8' })
    assert.equal(p.status, status, `${file} ${query}: ${p.stderr}`)
    if (status) assert.equal(p.stdout, '')
    const rows = p.stdout.split('\n').slice(0, -1).map(line => JSON.parse(line))
    if (result) assert.deepEqual(rows, result)
    result = rows
  }
  return result
}

const sample = readFileSync('../example.pbible', 'utf8')
for (const id of ['JHN.5.003', 'JHN.3.016', 'TOB.01.7', 'TOB.1', 'tob.1.7']) compare(sample, id, 2)
assert.equal(compare(sample.replace('مثال', '\\ud83d\\udcd6'), 'TOB.1.6').at(-1)[2], '📖')
for (const input of [sample, gzipSync(sample, { level: 1 }), gzipSync(sample, { level: 9 })]) {
  assert.deepEqual(compare(input, 'TOB.1.7').at(-1), ['TOB.1.6', 7, 'مثال'])
  assert.deepEqual(compare(input, 'TOB.1.10').at(-1), ['TOB.1.10', 10, '  عينة  '])
  compare(input, 'TOB.1.8', 1)
}
const gz = gzipSync(sample)
for (const bad of [sample.replace('JHN', 'TOB'), sample.replace('2,4]', '2,5]'),
  sample.replace('10,10', '7,10'), sample.replace(',1,', ',1e0,'), sample.slice(0,-1),
  sample.replace('مثال', '\\ud800'), sample.replace('مثال', 'x'.repeat(65536)),
  Buffer.concat([Buffer.from([255]), Buffer.from(sample)]), gz.subarray(0,-1),
  Buffer.concat([gz, Buffer.alloc(1)]), Buffer.concat([gz, gzipSync('')])]) compare(bad, 'TOB.1.7', 2)

const alternate = { number: 3, content: [{ type: 'verse', number: '1a', alternate: '2:28a', content: ['Synthetic A'] },
  { type: 'verse', number: '1b', alternate: '2:28b', content: ['Synthetic B'] }], footnotes: [] }
const fixture = lines([['pchapter', 1, 'https://example.org/test', 'test', 'en', 'ltr', 'edition-specific', 'selection', 1, 1],
  JSON.parse(sample.split('\n')[1]), ['book', 'JOL', 'Test', 1], ['chapter', 3, alternate]])
assert.deepEqual(compare(fixture, 'JOL.3').at(-1), ['JOL.3', 0, alternate])
compare(fixture, 'JOL.2', 1)
compare(fixture, 'JOL.03', 2)
compare(fixture, 'JOL.3.1', 2)
compare(fixture.replace('"number":3', '"number":2'), '', 2)
compare(fixture.replace('"footnotes"', '"missing"'), '', 2)

for (const rich of [false, true]) {
  const tag = rich ? 'pchapter' : 'pbible'
  const expected = []
  const records = []
  for (const book of source.books) {
    const rows = []
    for (const { chapter } of book.chapters) {
      const id = `${book.id}.${chapter.number}`
      if (rich) {
        rows.push(['chapter', chapter.number, chapter])
        expected.push([id, 0, chapter])
      } else for (const verse of chapter.content) {
        if (verse.type !== 'verse') continue
        const value = text[expected.length]
        rows.push(['verse', chapter.number, verse.number, verse.number, value])
        expected.push([index.refs[expected.length], verse.number, value])
      }
    }
    records.push(['book', book.id, book.name, rows.length], ...rows)
  }
  const header = [tag, 1, url, index.revision, 'en', 'ltr', 'edition-specific', 'all-books', source.books.length, expected.length]
  const rights = ['rights', url, 'public-domain', 'public-domain', index.credit, 'Public domain',
    rich ? 'AO Lab chapter objects only. No audio or navigation links.' : 'Plain text only. No notes, paragraph structure, separate headings or publisher styling. Superscriptions may be merged into verses.']
  const bytes = gzipSync(lines([header, rights, ...records]), { level: 9 })
  const [h, r, ...out] = compare(bytes)
  assert.deepEqual([h, r], [header, rights])
  assert.deepEqual(out.filter(row => row[0] === 'book'), records.filter(row => row[0] === 'book'))
  assert.deepEqual(out.filter(row => row[0] !== 'book'), expected)
  const ref = rich ? 'GEN.1' : 'JHN.3.16'
  assert.deepEqual(compare(bytes, ref).at(-1), expected.find(row => row[0] === ref))
  if (!rich) compare(bytes, 'JHN.5.4', 1)
  writeFileSync(`.blood/bsb.${tag}.gz`, bytes)
  console.log(tag, expected.length, 'units matched source;', bytes.length, 'bytes')
}

// Optional local AO Lab responses, downloaded separately to keep the test offline.
if (process.argv[2]) {
  const chapters = [1, 2, 3, 4].map(n => JSON.parse(readFileSync(`${process.argv[2]}/joel-${n}.json`)))
  const { translation, book } = chapters[0]
  assert.equal(translation.id, 'heb_wlc')
  assert.equal(translation.license.publicDomain, true)
  assert.equal(translation.textDirection, 'rtl')
  assert.equal(book.numberOfChapters, chapters.length)
  const edition = 'https://bible.helloao.org/api/heb_wlc/complete.json'
  const records = chapters.map(({ chapter, book: b, translation: t }, i) => {
    assert.equal(b.id, 'JOL')
    assert.equal(t.sha256, translation.sha256)
    assert.equal(chapter.number, i + 1)
    return ['chapter', chapter.number, chapter]
  })
  const bytes = gzipSync(lines([
    ['pchapter', 1, edition, translation.sha256, 'he', 'rtl', 'edition-specific', 'selection', 1, 4],
    ['rights', edition, 'public-domain', 'public-domain', `${translation.name} · AO Lab`, 'Public domain', 'Joel only. Chapter objects only.'],
    ['book', book.id, book.name, 4], ...records,
  ]), { level: 9 })
  const rows = compare(bytes).slice(3)
  assert.deepEqual(rows, chapters.map(({ chapter }) => [`JOL.${chapter.number}`, 0, chapter]))
  const counts = list => list.map(ch => ch.content.filter(item => item.type === 'verse').length)
  assert.deepEqual(counts(rows.map(row => row[2])), [20, 27, 5, 21])
  const english = readFileSync('.blood/bsb.pchapter.gz')
  assert.deepEqual(counts(source.books.find(b => b.id === 'JOL').chapters.map(c => c.chapter)), [20, 32, 21])
  compare(english, 'JOL.4', 1)
  assert.deepEqual(compare(bytes, 'JOL.4').at(-1), rows[3])
  writeFileSync('.blood/joel.pchapter.gz', bytes)
  console.log('WLC Joel: 4 chapters matched source;', bytes.length, 'bytes')
}
