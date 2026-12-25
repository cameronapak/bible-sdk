// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@faith-tools/sensible-ui/code', () => ({}))
vi.mock('../../../docs/code', () => ({ showCode: vi.fn() }))
vi.mock('../../../src/passage-input', () => ({ definePassageInput: vi.fn() }))

afterEach(() => vi.unstubAllGlobals())

async function queuedReopen() {
  vi.resetModules()
  document.body.innerHTML = readFileSync(`${import.meta.dirname}/index.html`, 'utf8')
  const $ = id => document.getElementById(id)
  $('study').hidePopover = vi.fn()
  $('status').scrollIntoView = vi.fn()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const sent = []
  const worker = { postMessage: message => sent.push(message) }
  vi.stubGlobal('Worker', class { constructor() { return worker } })
  await import('./app.js')
  const reply = data => worker.onmessage({ data })
  const refresh = () => reply({ type: 'refresh' })
  const state = generation => reply({ type: 'state', generation, installed: ['JHN'], updates: [],
    catalog: { books: [{ id: 'JHN', name: 'John', bytes: 100 }] } })
  state('first')
  reply({ type: 'read', passage: { passageId: 'JHN.3.16', version: { title: 'BSB' }, html: '' } })
  const passageId = 'JHN.11.35'
  $('address').dispatchEvent(new CustomEvent('change', { detail: { passageId } }))
  expect(sent.at(-1)).toEqual({ type: 'read', passageId })
  reply({ type: 'read', passage: { passageId, version: { title: 'BSB' },
    html: '<span class="scripture-verse">Previous</span>', notes: [{ passageId, text: 'Old note' }] } })
  expect($('text').querySelector('.word').textContent).toBe('Previous')
  sent.length = 0
  refresh()
  refresh()
  state('second')
  expect($('text').querySelector('.word')).toBeNull()
  expect($('notes').textContent).not.toContain('Old note')
  return { $, sent, refresh, state, reply, passageId }
}

it('does not read the previous worker snapshot or hide the error when the queued reopen fails', async () => {
  const { $, sent, reply, state, passageId } = await queuedReopen()
  reply({ type: 'error', message: 'Cannot restore library' })
  expect(sent).toEqual([{ type: 'open' }, { type: 'open' }])
  expect($('status').textContent).toContain('Cannot restore library')
  expect($('text').querySelector('.word')).toBeNull()
  expect($('address').hasAttribute('disabled')).toBe(true)
  expect($('retry').hidden).toBe(false)
  $('retry').click()
  expect(sent).toHaveLength(3)
  expect(sent.at(-1)).toEqual({ type: 'open' })
  state('second')
  expect(sent.at(-1)).toEqual({ type: 'read', passageId })
})

it('drains other-tab refreshes before reading and drops stale words and notes if the verse disappeared', async () => {
  const { $, sent, refresh, state, reply, passageId } = await queuedReopen()
  refresh()
  state('third')
  state('third')
  expect(sent).toEqual([{ type: 'open' }, { type: 'open' }, { type: 'open' }, { type: 'read', passageId }])
  reply({ type: 'error', message: 'Verse not found' })
  expect($('status').textContent).toBe('Verse not found')
  expect($('reading').inert).toBe(false)
  expect($('edition').textContent).toBe('BSB · Example')
  expect($('text').textContent).not.toContain('Previous')
  expect($('chapter').hidden).toBe(true)
})
