const $ = id => document.getElementById(id)
const worker = new Worker('worker.js', { type: 'module' })
let catalog, active, offset, chapters, shell = false
const send = message => worker.postMessage(message)
const node = (tag, text) => {
  const element = document.createElement(tag)
  element.textContent = text
  return element
}
function network() {
  $('network').textContent = !navigator.onLine ? 'Offline' : shell && active ? '✓ Ready offline' : 'Offline reader'
}
addEventListener('online', network)
addEventListener('offline', network)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
  shell = true
  network()
}).catch(() => { $('network').textContent = 'Offline reload unavailable' })

function size() {
  const item = catalog[$('pack').value]
  const bytes = item.bytes < 1e6 ? `${(item.bytes / 1000).toFixed(1)} KB` : `${(item.bytes / 1e6).toFixed(2)} MB`
  $('size').textContent = `${item.count.toLocaleString()} verses · ${bytes} compressed`
  $('download').textContent = active ? 'Replace download' : 'Download'
  $('download').disabled = active?.hash === item.hash
}
function busy(message, cancel = false) {
  $('status').textContent = message
  $('progress').hidden = !cancel
  $('meter').removeAttribute('value')
  for (const id of ['engine', 'pack', 'remove', 'download']) $(id).disabled = !!message
  $('reader').inert = !!message
  if (!message) size()
}
function read(id) {
  $('query').value = ''
  const [book, chapter] = id.split('.')
  $('book').value = book
  const numbers = active.books.find(b => b.id === book).chapters
  $('chapter').replaceChildren(...numbers.map(n => new Option(`Ch. ${n}`, n)))
  $('chapter').value = chapter
  $('controls').hidden = false
  send({ id })
}
function search(start = 0) {
  const query = $('query').value.trim()
  if (!query) return read(`${$('book').value}.${$('chapter').value}`)
  offset = start
  $('controls').hidden = true
  send({ query, offset })
}
function page(previous, next) {
  for (const [id, action] of [['prev', previous], ['next', next]]) {
    $(id).disabled = !action
    $(id).onclick = () => { action(); $('query').scrollIntoView() }
  }
}
function render(data) {
  const output = $('output')
  output.replaceChildren()
  if (data.results) {
    const range = data.total ? `${data.offset + 1}–${data.offset + data.results.length} of ${data.total.toLocaleString()}` : 'No matches'
    output.append(node('p', `${range} in ${catalog[active.key].name} · ${data.ms.toFixed(2)} ms`))
    for (const hit of data.results) {
      const button = node('button', hit.text)
      button.className = 'hit'
      button.prepend(node('b', hit.name))
      button.onclick = () => read(hit.id)
      output.append(button)
    }
    page(offset && (() => search(offset - 20)), offset + 20 < data.total && (() => search(offset + 20)))
    return
  }
  const article = document.createElement('article')
  for (const line of data.lines) {
    if ('heading' in line) article.append(node('h2', line.heading))
    else {
      const span = node('span', line.text + ' ')
      span.prepend(node('sup', line.number))
      if (line.ref === data.id) span.className = 'focus'
      article.append(span)
    }
  }
  output.append(article)
  if (data.notes.length) {
    const notes = document.createElement('details')
    notes.append(node('summary', `Chapter notes (${data.notes.length})`))
    for (const note of data.notes) notes.append(node('p', `${note.reference.verse}. ${note.text}`))
    output.append(notes)
  }
  article.querySelector('.focus')?.scrollIntoView()
  const i = chapters.indexOf(`${$('book').value}.${$('chapter').value}`)
  page(i > 0 && (() => read(chapters[i - 1])), i + 1 < chapters.length && (() => read(chapters[i + 1])))
}
worker.onmessage = ({ data }) => {
  if (data.progress !== undefined) {
    $('meter').value = data.progress
    if (data.progress === 1) { $('progress').hidden = true; $('status').textContent = 'Verifying and indexing…' }
  } else if (data.error) {
    busy('')
    $('engine').value = active?.engine ?? 'TypeScript'
    $('status').textContent = data.error
  } else if (data.empty || data.ready) {
    const old = active
    active = data.ready
    network()
    $('saved').hidden = $('reader').hidden = !active
    $('intro').hidden = !!active
    $('settings').open = !active
    $('title').textContent = active ? catalog[active.key].name : 'Read and search offline'
    if (active) $('pack').value = active.key
    busy('')
    if (!active) return
    $('stats').textContent = `${active.count.toLocaleString()} verses · ${active.engine} index built in ${active.ms.toFixed(1)} ms`
    $('credit').textContent = active.credit
    const same = old?.hash === active.hash
    const selected = same ? `${$('book').value}.${$('chapter').value}` : null
    chapters = active.books.flatMap(b => b.chapters.map(n => `${b.id}.${n}`))
    $('book').replaceChildren(...active.books.map(b => new Option(b.name, b.id)))
    read(selected ?? chapters[0])
  } else if (data.results ? data.query === $('query').value.trim() && data.offset === offset : !$('query').value.trim()) render(data)
}
$('query').oninput = () => search()
$('examples').onclick = e => { if (e.target.tagName === 'BUTTON') { $('query').value = e.target.textContent; search() } }
$('book').onchange = () => read(chapters.find(id => id.startsWith(`${$('book').value}.`)))
$('chapter').onchange = () => read(`${$('book').value}.${$('chapter').value}`)
$('pack').onchange = size
$('download').onclick = () => { busy('Downloading…', true); send({ key: $('pack').value, engine: $('engine').value }) }
$('cancel').onclick = () => send({ cancel: true })
$('remove').onclick = () => { if (confirm('Remove the saved Bible from this browser?')) { busy('Removing…'); send({ remove: true }) } }
$('engine').onchange = () => { if (active) { busy('Rebuilding index…'); send({ engine: $('engine').value }) } }
worker.onerror = () => { $('status').textContent = 'Could not start the reader. Reload to retry.' }
try {
  catalog = await (await fetch('catalog.json')).json()
  for (const [key, entry] of Object.entries(catalog)) $('pack').add(new Option(entry.name, key))
  $('pack').value = catalog.JHN ? 'JHN' : 'all'
  busy('Opening library…')
  send({ engine: $('engine').value })
} catch { $('status').textContent = 'Connect and reload to open the library.' }
