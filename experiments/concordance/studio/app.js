import '@faith-tools/sensible-ui/code'
import { showCode } from '../../../docs/code'
import { john316 } from '../../../docs/examples'
import { formatPassageForDisplay, tryParsePassage } from 'grab-bcv'
import { definePassageInput } from '../../../src/passage-input'
import { passageInputCommit } from '../../../src/dom-runtime'
import { enableWordSearch, closeWordSearch } from './word-search.js'

definePassageInput()
const $ = id => document.getElementById(id)
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
const mobile = matchMedia('(max-width: 820px)')
let state, pending, missing, page, passageId, reopen, queuedRead, shellReady = false
const selected = new Set()
const bytes = n => n < 1e6 ? `${(n / 1000).toFixed(1)} KB` : `${(n / 1e6).toFixed(2)} MB`
const size = books => bytes(books.reduce((n, book) => n + book.bytes, 0))
const installed = book => state.installed.includes(book?.id)
const bookOf = id => state.catalog.books.find(book => book.id === id.split('.')[0])

function network() {
  $('network').textContent = shellReady === null ? 'Offline reload unavailable'
    : !navigator.onLine ? 'Offline'
    : shellReady && state?.installed.length ? 'Ready offline' : 'Online'
}
addEventListener('online', network)
addEventListener('offline', network)
if (!navigator.serviceWorker) shellReady = null
else navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready)
  .then(() => { shellReady = true }, () => { shellReady = null }).finally(network)
network()

function choose(first, second, active) {
  $(first).setAttribute('aria-pressed', String(!active))
  $(second).setAttribute('aria-pressed', String(active))
}
function inspect(open) {
  $('inspect').setAttribute('aria-expanded', String(open))
  $('inspector').hidden = !open
  $('reader').inert = open && mobile.matches
  if (!open || mobile.matches) feedback(open)
}
function feedback(pane) {
  $(pane ? 'pane-feedback' : 'reader-feedback').append($('feedback'))
}
function closePane() {
  inspect(false)
  $('inspect').focus()
}
function showPane(tab) {
  for (const [button, section] of [['proposal', 'brief'], ['downloads', 'library'], ['code', 'snippet']]) {
    $(button).ariaPressed = String(button === tab)
    $(section).hidden = button !== tab
  }
  if (tab === 'code') example()
  $('inspector').scrollTop = 0
}
$('theme').onclick = () => document.documentElement.classList.toggle('dark')
$('inspect').onclick = () => inspect($('inspector').hidden)
$('done').onclick = closePane
addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('inspector').hidden && (mobile.matches || $('inspector').contains(event.target))) closePane()
})
mobile.onchange = () => inspect(!mobile.matches)
inspect(!mobile.matches)
for (const tab of ['proposal', 'downloads', 'code']) $(tab).onclick = () => showPane(tab)
$('about').onclick = () => { inspect(true); showPane('proposal'); $('proposal').focus() }
$('manage').onclick = () => {
  inspect(true)
  showPane('downloads')
  $('picker').open = true
  $('picker').querySelector('summary').focus()
}

function example(effect = $('effect').ariaPressed === 'true') {
  choose('promise', 'effect', effect)
  const id = passageId || 'JHN.3.16'
  const searching = !$('find').hidden
  const request = searching ? `bible.search({ query: 'love your enemies' })` : `bible.getPassage({ passageId: '${id}', includeNotes: true })`
  $('snippet').querySelector('h2').textContent = searching ? 'Search the full Bible' : 'Read a passage'
  showCode('example', 'js', [
    `import { offlineBible } from '@faith-tools/bible-sdk/offline'`,
    `import { createScriptureClient } from '@faith-tools/bible-sdk/data${effect ? '/effect' : ''}'`,
    ...(effect ? [`import { Effect } from 'effect'`] : []),
    '',
    'const library = offlineBible({',
    `  catalog: new URL('./catalog.json', location.href).href`,
    '})',
    searching ? `await library.install('all')` : `await library.install(['${id.split('.')[0]}'])`,
    '// On later visits, open without installing again.',
    `const snapshot = await library.open({ fuzzy: ${$('fuzzy').checked} })`,
    'const bible = createScriptureClient(snapshot)',
    `const ${searching ? 'results' : 'passage'} = await ${effect ? `Effect.runPromise(${request})` : request}`,
  ])
}
$('promise').onclick = () => example(false)
$('effect').onclick = () => example(true)

function selection() {
  const chosen = state.catalog.books.filter(book => selected.has(book.id))
  const add = chosen.filter(book => !installed(book))
  const remove = chosen.filter(installed)
  $('selection').textContent = `${chosen.length} selected${add.length ? ` · ${size(add)} to download` : ''}`
  $('clear').disabled = !!pending || !chosen.length
  $('install').disabled = !!pending || !add.length
  $('remove').disabled = !!pending || !remove.length
  $('install').onclick = () => send({ type: 'install', books: add.map(book => book.id) }, true)
  $('remove').onclick = () => removeBooks(remove)
}
function removeBooks(books) {
  const all = !books
  const name = all ? 'all installed books' : books.map(book => book.name).join(', ')
  if (confirm(`Remove ${name} from this device? You’ll need to download them again to read offline.`)) {
    send({ type: 'remove', books: all ? 'all' : books.map(book => book.id) }, true)
  }
}
function renderBooks(checked) {
  const { catalog, revision, updates, installed: ids } = state
  const saved = catalog.books.filter(installed)
  const count = `${ids.length} of ${catalog.books.length} books`
  $('summary').textContent = `${count} installed · ${size(saved)} of ${size(catalog.books)}`
  $('coverage').textContent = `BSB · ${ids.length === 1 ? `${saved[0].name} only` : count}`
  $('full').textContent = `Install full Bible · ${size(catalog.books.filter(book => !installed(book)))}`
  $('full').hidden = ids.length === catalog.books.length
  $('storage').max = catalog.books.length
  $('storage').value = ids.length
  $('revision').textContent = revision ? `Installed revision: ${revision.slice(0, 12)}` : ''
  $('revision').title = revision || ''
  $('updates').textContent = updates.length ? `${updates.length} book${updates.length === 1 ? '' : 's'} to update.`
    : state.metadataChanged ? 'New revision. No book downloads needed.'
    : checked ? 'No updates available.' : ''
  $('update').hidden = !updates.length && !state.metadataChanged
  const scroll = $('books').scrollTop
  $('books').replaceChildren(...catalog.books.map(book => {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.value = book.id
    input.checked = selected.has(book.id)
    input.onchange = () => {
      if (input.checked) selected.add(book.id)
      else selected.delete(book.id)
      selection()
    }
    const info = document.createElement('small')
    info.textContent = installed(book) ? 'Installed' : bytes(book.bytes)
    label.append(input, book.name, info)
    return label
  }))
  $('books').scrollTop = scroll
  network()
}
$('clear').onclick = () => {
  selected.clear()
  for (const input of $('books').querySelectorAll('input')) input.checked = false
  selection()
}
$('john').onclick = () => send({ type: 'install', books: ['JHN'] }, true)
$('all').onclick = () => send({ type: 'install', books: 'all' }, true)
$('full').onclick = () => send({ type: 'install', books: 'all' })
$('remove-all').onclick = () => removeBooks()
for (const type of ['check', 'update', 'compare']) $(type).onclick = () => send({ type }, true)
$('retry').onclick = () => send({ type: 'open' })
$('cancel').onclick = () => {
  $('cancel').disabled = true
  $('status').textContent = 'Cancelling…'
  worker.postMessage({ type: 'cancel' })
}

function promptBook() {
  const book = missing ? bookOf(missing) : !state.installed.length && bookOf('JHN')
  $('prompt').hidden = !book
  if (!book) return
  $('hint').textContent = missing ? `${book.name} isn’t installed on this device.`
    : 'Download the Berean Standard Bible once. Then type to search, even in airplane mode.'
  $('install-book').textContent = `Install ${book.name} · ${bytes(book.bytes)}`
  $('install-book').onclick = () => send({ type: 'install', books: [book.id] })
}
function mode(searching) {
  closeWordSearch()
  choose('passage', 'search', searching)
  $('lookup').hidden = searching
  $('find').hidden = !searching
  $('reading').hidden = searching
  $('results').hidden = !searching || !page
  $('examples').hidden = !searching || !!$('query').value.trim() || !state?.installed.length
  if (!$('snippet').hidden) example()
  missing = null
  if (state) promptBook()
  if (!pending && state) $('status').textContent = ''
}
$('passage').onclick = () => { mode(false); $('address').focus() }
$('search').onclick = () => { mode(true); $('query').focus() }
function read(id) {
  if (pending || !state) return
  // Leave the picker ready to browse again. The passage heading identifies the current selection.
  picker.value = ''
  mode(false)
  feedback(false)
  if (!bookOf(id)) $('status').textContent = 'This book isn’t available in the Berean Standard Bible.'
  else if (!installed(bookOf(id))) {
    missing = id
    promptBook()
  } else send({ type: 'read', passageId: id })
}
function reference(text) {
  const parsed = tryParsePassage(text.trim().replace(/[–—]/g, '-'))
  if (!parsed.ok) return
  const { canonical, start, end, rangeType } = parsed.value
  if (start.book !== end.book) return
  return { id: canonical.replace(`-${start.book}.`, '-'), label: formatPassageForDisplay(parsed.value), book: start.book, rangeType }
}
const picker = $('address')
picker.addEventListener('change', ({ detail }) => {
  if (detail.passageId) read(detail.passageId)
  else mode(false)
})
// The SDK picker validates one chapter. The offline reader also accepts same-book spans.
picker.addEventListener(passageInputCommit, () => {
  if (picker.validity.valid) return
  const span = reference(picker.shadowRoot.querySelector('input').value)
  if (!span) {
    $('status').textContent = picker.validationMessage
    return
  }
  read(span.id)
})
function display(passage) {
  closeWordSearch()
  $('study-hint').hidden = !passage
  passageId = passage?.passageId
  $('title').textContent = passage?.reference ?? 'John 3:16'
  $('edition').textContent = passage ? 'BSB' : 'BSB · Example'
  const text = $('text')
  if (passage) {
    // Only the SDK's escaped AO Lab display markup enters this reader. Notes appear below.
    text.innerHTML = passage.html
    for (const note of text.querySelectorAll('.scripture-note')) note.remove()
    enableWordSearch(word => {
      $('query').value = word
      $('fuzzy').checked = false
      mode(true)
      search()
      window.scrollTo(0, 0)
      $('query').focus({ preventScroll: true })
    })
  } else {
    const number = document.createElement('sup')
    number.className = 'scripture-verse-number'
    number.textContent = '16'
    text.replaceChildren(number, ` ${john316.join('')}`)
  }
  $('credit').textContent = passage?.version.title || 'Berean Standard Bible'
  const notes = passage?.notes ?? []
  $('notes').open = false
  $('notes').hidden = !notes.length
  $('notes').querySelector('summary').textContent = `Notes (${notes.length})`
  $('notes').querySelector('div').replaceChildren(...notes.map(note => {
    const line = document.createElement('p')
    line.textContent = `${note.passageId} · ${note.text}`
    return line
  }))
  const [book, chapter, verse] = passageId?.split('.') ?? []
  $('chapter').hidden = !verse
  if (verse) {
    const name = `${bookOf(book).name} ${chapter}`
    $('chapter').textContent = `Read ${name}`
    $('chapter').onclick = () => read(`${book}.${chapter}`)
  }
  if (!$('snippet').hidden) example()
}
display()

// Search never takes the library lock or disables the input. Ignore superseded replies.
let sequence = 0
function search(offset = 0) {
  const query = $('query').value.trim()
  const id = ++sequence
  const jump = /\d/.test(query) && reference(query)
  $('jump').hidden = !jump
  if (jump) {
    $('jump').textContent = `Read ${jump.label}`
    $('jump').onclick = () => read(jump.id)
  }
  $('examples').hidden = $('find').hidden || !!query || !state?.installed.length
  if (!query || !state?.installed.length) return resetResults()
  if (jump && (jump.rangeType !== 'single' || !state.installed.includes(jump.book))) return resetResults()
  worker.postMessage({ type: 'search', id, query: jump ? jump.id : query, fuzzy: $('fuzzy').checked, offset })
}
function resetResults() {
  page = null
  $('results').hidden = true
}
$('search-form').onsubmit = event => {
  event.preventDefault()
  if (!$('jump').hidden) $('jump').click()
}
$('query').oninput = event => { if (!event.isComposing) search() }
$('query').oncompositionend = () => search()
for (const button of $('examples').querySelectorAll('button')) button.onclick = () => {
  $('query').value = button.textContent
  $('query').focus()
  search()
}
$('fuzzy').onchange = () => {
  if (!$('snippet').hidden) example()
  search()
}
$('prev').onclick = () => search(page.offset - 20)
$('next').onclick = () => search(page.offset + 20)
function action(text, onclick) {
  const button = document.createElement('button')
  button.dataset.variant = 'ghost'
  button.textContent = text
  button.onclick = onclick
  return button
}
function results(data) {
  const paging = page && page.offset !== data.offset && page.query === data.query
  page = data
  const words = new Set(data.words)
  const { total, offset, corrections, items, ms } = data
  const range = total ? `${offset + 1}–${offset + items.length} of ${total.toLocaleString()}` : 'No matches'
  $('count').textContent = `${range} · ${$('fuzzy').checked ? 'Typos allowed' : 'Exact'} · ${ms.toFixed(2)} ms`
  $('corrections').replaceChildren()
  if (corrections.length) $('corrections').append('Did you mean:', ...corrections.map(word => action(word, () => {
    $('query').value = word
    search()
  })))
  $('hits').replaceChildren(...items.map(hit => {
    const button = action(hit.reference, () => {
      read(hit.passageId)
      window.scrollTo(0, 0)
    })
    const verse = document.createElement('span')
    for (const token of hit.text.split(/([a-z0-9]+)/i)) {
      if (!words.has(token.toLowerCase())) verse.append(token)
      else {
        const mark = document.createElement('mark')
        mark.textContent = token
        verse.append(mark)
      }
    }
    button.append(verse)
    return button
  }))
  $('prev').hidden = !offset
  $('next').hidden = offset + items.length >= total
  $('results').hidden = $('find').hidden
  if (paging) window.scrollTo(0, 0)
}

const messages = {
  open: 'Opening library…', check: 'Checking for updates…', install: 'Installing…', remove: 'Removing…',
  update: 'Updating…', compare: 'Comparing…', read: 'Reading…',
}
function controls() {
  const busy = !!pending || !state
  for (const id of ['check', 'install-book', 'full', 'update', 'jump', 'manage']) $(id).disabled = busy
  picker.toggleAttribute('disabled', busy)
  $('john').disabled = busy || state.installed.includes('JHN')
  $('all').disabled = busy || state.installed.length === state.catalog.books.length
  $('compare').disabled = busy || !state.installed.length
  // A corrupt library cannot open, but the reader can still discard it after confirmation.
  $('remove-all').disabled = !!pending || state?.installed.length === 0
  $('results').inert = $('examples').inert = $('books').inert = $('reading').inert = busy
  $('retry').hidden = !!state || !!pending
  $('reading').ariaBusy = String(pending?.type === 'read')
  if (state) selection()
  else $('install').disabled = $('remove').disabled = $('clear').disabled = true
}
function send(message, pane = false) {
  if (pending) return
  pending = message
  feedback(pane)
  $('status').textContent = message.type === 'read' ? '' : messages[message.type]
  $('progress').hidden = !['install', 'update'].includes(message.type)
  $('meter').removeAttribute('value')
  $('cancel').disabled = false
  if (pane && !$('progress').hidden) $('inspector').scrollTop = 0
  controls()
  worker.postMessage(message)
}
function finish(message = '') {
  if (message && pending?.type === 'open') {
    // The worker may still hold the last snapshot. Require a successful reopen before using it.
    reopen = false
    state = null
    queuedRead ??= passageId
    display()
    search()
    network()
  }
  pending = null
  $('status').textContent = message && !state ? `${message} Retry or use Downloads → Remove all to reset local books.` : message
  $('progress').hidden = true
  controls()
  if (message) $('status').scrollIntoView({ block: 'nearest' })
  if (reopen) {
    reopen = false
    send({ type: 'open' })
  }
}
function refresh(data) {
  const type = pending?.type
  const changed = !state || state.generation !== data.generation
  state = data
  if (type === 'install' || type === 'remove') {
    for (const id of selected) {
      if ((pending.books === 'all' || pending.books.includes(id)) && data.installed.includes(id) === (type === 'install')) selected.delete(id)
    }
  }
  renderBooks(type === 'check')
  if (changed) {
    // Keep only the address across generations, even if another tab queued a reopen.
    const target = missing && installed(bookOf(missing)) ? missing : queuedRead || passageId
    if (target === missing) missing = null
    const first = data.catalog.books.find(installed)
    queuedRead = !first ? null : target && installed(bookOf(target)) ? target
      : data.installed.includes('JHN') ? 'JHN.3.16' : `${first.id}.1`
    display()
    picker.books = data.catalog.books.map(({ id, name }) => ({ id, title: name }))
    resetResults()
    search()
    $('timings').textContent = ''
  }
  promptBook()
  finish()
  if (!pending && queuedRead) {
    const id = queuedRead
    queuedRead = null
    send({ type: 'read', passageId: id }, $('reader').inert)
  }
}
worker.onmessage = ({ data }) => {
  switch (data.type) {
    case 'refresh':
      if (pending) reopen = true
      else send({ type: 'open' })
      return
    case 'state': return refresh(data)
    case 'progress':
      $('meter').max = data.total
      $('meter').value = data.completed
      if (!$('cancel').disabled) $('status').textContent = `${messages[pending?.type]} ${data.completed} of ${data.total}`
      return
    case 'error':
      if (data.id === undefined) return finish(data.message)
      if (data.id === sequence) { resetResults(); $('status').textContent = data.message }
      return
    case 'read': display(data.passage); break
    case 'search':
      if (data.id === sequence) results(data)
      return
    case 'compare':
      $('timings').textContent = `TypeScript ${data.typescript.toFixed(2)} ms · Blood ${data.blood.toFixed(2)} ms · ${bytes(data.bytes)} raw Wasm`
      $('timings').scrollIntoView({ block: 'nearest' })
  }
  finish()
}
worker.onerror = () => finish('The offline reader stopped. Reload the page to try again.')
send({ type: 'open' })
