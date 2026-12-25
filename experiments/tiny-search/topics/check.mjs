import assert from 'node:assert/strict'
import test from 'node:test'
import { compileTopics } from './generate.mjs'
import { compileBerean } from './berean.mjs'
import { openTopics } from './topics.mjs'
import { combine, createRetriever, reference } from './retrieve.mjs'
import { createHash } from 'node:crypto'
import { decodeModel } from './model.mjs'
import { compress, openFile, serialize } from './portable.mjs'
import './check-offline.mjs'

test('Q3 keeps scales, row boundaries and low-nibble-first Blood weights', () => {
  const bytes = new Uint8Array(50)
  bytes.set([99, 21, 0b00000101, 0b00111001, 0b01110110]) // 0 1 2 3 4 5 6 6
  const expanded = decodeModel(bytes, 3)
  assert.deepEqual([...expanded.slice(0, 5)], [99, 0x65, 0x87, 0xa9, 0xbb])
  assert.deepEqual([...expanded.slice(32, 35)], [0x55, 21, 0x55])
  assert.equal(decodeModel(expanded, 4), expanded)
  assert.throws(() => decodeModel(bytes.slice(1), 3))
})

test('portable files need a trusted release for the right source, including all text and links', async () => {
  const data = { ...scripture, text: ['a', 'b', 'c', 'd'] }
  const entries = [['Hope', [['JHN.5.3', 'JHN.5.5']]]]
  const json = serialize({ sha256: 'workbook', source: 'Top' }, data, entries, 'ao')
  const hash = createHash('sha256').update(json).digest('hex')
  const file = await compress(json)
  const copy = await openFile(file, { ao: hash })
  assert.deepEqual(copy.scripture, data)
  assert.deepEqual(copy.entries, entries)
  assert.equal(copy.credit, 'Berean Standard Bible · Public domain')
  assert.match(copy.topicCredit, /adapted.*bereanbible\.com\/bsb_topical_index.xlsx.*openbible\.info\/topics\/.*creativecommons\.org\/licenses\/by\/4\.0\//)
  const { topicCredit, ...legacy } = JSON.parse(json)
  const old = await compress(JSON.stringify(legacy))
  const oldHash = createHash('sha256').update(JSON.stringify(legacy)).digest('hex')
  await assert.rejects(openFile(old, { ao: hash }), /Unrecognized/)
  await assert.rejects(openFile(old, { stream: oldHash }), /Unrecognized/)
  await assert.rejects(openFile(old, {}, { channel: 'berean', hash: oldHash }), /Unsupported/)
  const saved = await openFile(old, { ao: hash }, { channel: 'ao', hash: oldHash })
  assert.equal(saved.file, old)
  assert.equal(saved.hash, oldHash)
  assert.equal((await openFile(saved.download, {}, saved)).hash, hash)
  await assert.rejects(openFile(await compress(json.replace('Hope', 'Changed')), {}, saved), /Unrecognized/)
  const migrated = await openFile(old, { previous: { ao: oldHash } })
  assert.equal((await openFile(migrated.download, { ao: hash })).topicCredit, topicCredit)
  await assert.rejects(openFile(file, { berean: hash }), /Unsupported/)
  await assert.rejects(openFile(await compress(json.replace('"a"', '"z"')), { ao: hash }), /Unrecognized/)
  await assert.rejects(openFile(file.slice(0, -5), { ao: hash }))
  await assert.rejects(openFile(await compress('a'.repeat(6_000_001)), { ao: hash }), /too large/)
})

test('reference lookup preserves actual ranges and abstains on unavailable verses', () => {
  assert.deepEqual(reference('John 5:3–5', scripture.refs), [{ start: 0, end: 1 }])
  assert.deepEqual(reference('John 5:4', scripture.refs), [])
  assert.deepEqual(reference('John 5', scripture.refs), [{ start: 0, end: 1 }])
  assert.equal(reference('I feel alone', scripture.refs), undefined)
})

test('overlap votes come from distinct topics and retain real endpoints', () => {
  const a = { start: 1, end: 2 }, b = { start: 3, end: 5 }, c = { start: 4, end: 6 }
  assert.deepEqual(combine([{ links: [a, b, a, a] }, { links: [c] }]), [b, a])
})

test('protects phrases, intersects before ranking and avoids automatic matches on negation', () => {
  const lines = [...Array(11).fill('peace'), 'peace and hope']
  const search = createRetriever(lines, { terms: () => [], lexicalScores: () => lines.map((_, i) => 12 - i) },
    { semanticScores: () => [16000, 12000] })
  assert.deepEqual(search('PEACE and hope'), { rows: [11], matches: [], exact: true })
  assert.deepEqual(search('hope peace').rows, [11])
  assert.equal(search('I feel alone').preview, true)
  assert.equal(search('I want peace').preview, true)
  assert.equal(search('I dont feel alone').preview, false)
  assert.equal(search('I don’t feel alone').preview, false)
})

const header = 'Topic\tOSIS\tQuality Score (based on percentage of votes for the passage)\t# Generated 2026-12-21. CC-BY License: www.openbible.info/topics\n'
const scripture = { edition: 'BSB', revision: 'test', refs: ['JHN.5.3', 'JHN.5.5', 'JHN.6.1', 'ROM.1.1'] }
const compile = rows => compileTopics(header + rows.join('\n'), scripture)

test('Berean links keep workbook order without filling in omitted or nonconsecutive verses', () => {
  const index = { ...scripture, books: { JHN: 'John', ROM: 'Romans' }, refs: [...scripture.refs, 'ROM.1.2', 'ROM.1.3', 'ROM.1.4'] }
  const data = compileBerean([['Hope', ['Romans 1:1, 2, 4', 'John 5:3–5', 'John 5:4']]], index)
  assert.deepEqual(data.rejected.map(x => x.ref), ['John 5:4'])
  const directory = openTopics({ ...index, format: 2 }, index, data.entries)
  assert.deepEqual(directory.passages(directory.shortcut('hope')), [
    { start: 3, end: 4 }, { start: 6, end: 6 }, { start: 0, end: 1 },
  ])
  assert.throws(() => compileBerean([['Hope', ['John 5:5–3']]], index), /Reversed/)
  assert.throws(() => compileBerean([['Hope', ['Unknown 1:1']]], index), /Unrecognized/)
})

test('retains ranges, reports absent endpoints and keeps book installs independent', () => {
  const { manifest, books, rejected } = compile([
    'hope\tJohn.5.3-John.6.1\t71', 'hope\tJohn.5.4\t100', 'hope\tRom.1.1\t93', 'hope\tJohn.5.5\t66',
  ])
  assert.deepEqual(rejected.map(row => row.osis), ['John.5.4'])
  const john = openTopics(manifest, scripture, books.get('JHN'))
  assert.deepEqual(john.passages(john.shortcut('Hope')), [{ start: 0, end: 2, score: 71 }])
  const all = openTopics(manifest, scripture, [...books.values()].flatMap(map => [...map]))
  assert.deepEqual(all.passages(all.shortcut('hope')).map(p => p.start), [3, 0])
  assert.throws(() => openTopics(manifest, { ...scripture, revision: 'new' }, []), /matching BSB/)
})

test('only explicitly chosen topics can surface sensitive associations', () => {
  const { manifest, books } = compile(['peace\tJohn.5.3\t80', 'feeling alone\tJohn.5.5\t90', 'self-control\tJohn.5.3\t55', 'self control\tJohn.5.5\t80'])
  const directory = openTopics(manifest, scripture, books.get('JHN'))
  assert.equal(directory.size, 3)
  assert.equal(directory.browse('self control')[0].links.length, 2)
  assert.equal(directory.browse('alon')[0].title, 'feeling alone')
  for (const query of ['feeling alone', 'I need peace', 'peace or war', 'peace和平', '']) assert.equal(directory.shortcut(query), undefined)
  assert.equal(directory.shortcut('PEACE').title, 'peace')
})

test('rejects corrupt rows instead of guessing references or scores', () => {
  for (const row of ['John.5.3\t101', 'John.5.3\t-1', 'John.5.5-John.5.3\t77', 'John.5.3-Rom.1.1\t90', 'John.5\t100']) {
    assert.throws(() => compile([`hope\t${row}`]))
  }
  assert.throws(() => compile(['hope\tJohn.5.3\t90', 'hope\tJohn.5.3\t80']), /Duplicate/)
})
