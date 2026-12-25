import { openTopics } from './topics.mjs'
import { combine, reference } from './retrieve.mjs'
import { startTrial } from './trial.mjs'
import { compress, installedFile, openFile, saveFile, serialize } from './portable.mjs'
import { openStream } from './stream.mjs'
import { digest } from './digest.mjs'

const get = id => document.getElementById(id)
const load = get('load'), query = get('query'), choices = get('choices'), results = get('passages')
get('theme').onclick = () => document.documentElement.classList.toggle('dark')
query.form.onsubmit = event => event.preventDefault()

async function request(path, options) {
  const response = await fetch(path, options)
  if (!response.ok) throw Error(`Failed to load ${path}`)
  return response
}

async function unpack({ hash, bytes }, type = 'json') {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid digest')
  const data = await (await request(`./${hash}.gz`)).arrayBuffer()
  if (data.byteLength !== bytes || await digest(data) !== hash) {
    throw Error('Download failed integrity check')
  }
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')))[type]()
}

get(BEREAN ? 'berean' : 'openbible').hidden = false
const blind = BEREAN && new URLSearchParams(location.search).get('blind') === '1'
if (BEREAN) {
  for (const link of document.querySelectorAll('footer a[href$=".txt"], footer a[href$=".md"]')) link.search = `?reader=${READER}`
  get('model-link').href = `https://huggingface.co/${CATALOG.model.name}`
  get('model-link').textContent = `${CATALOG.model.name.split('/')[1]} · ${CATALOG.model.bits}-bit`
  get('raw').textContent = `Build from source files · ${SOURCE_MB} MB`
  get('compare').hidden = get('model').hidden = false
  get('description').textContent = 'Find a verse by reference, a phrase you remember or what’s on your mind.'
  if (blind) {
    get('intro').querySelector('h1').textContent = 'Compare Scripture results'
    get('description').textContent = 'Rate two anonymous lists for relevance and whether you’d share them with someone in that situation. Six rounds. You can change the prompts.'
    get('compare').textContent = 'Return to search'
    get('compare').href = './'
  }
}
function run(worker, input, transfer = []) {
  return new Promise((resolve, reject) => {
    worker.onerror = reject
    worker.onmessage = ({ data }) => data.error ? reject(Error(data.error)) : resolve(data)
    worker.postMessage(input, transfer)
  })
}

const raw = get('raw')
const save = get('save'), update = get('update'), notice = get('notice')
let active, installed, pending

async function release(channel, pin) {
  const hash = channel === 'stream' ? pin.hash : pin
  const extension = channel === 'stream' ? 'zip' : 'json.gz'
  const file = await (await request(`./${hash}.${extension}`, { cache: 'no-store' })).blob()
  return channel === 'stream' ? openStream(file, [pin], CATALOG) : openFile(file, { [channel]: hash })
}

function busy(value) {
  for (const control of [raw, load, save, update, get('open'), get('replace')]) control.disabled = value
}

function reflectInstallation() {
  const saved = active.hash === installed?.hash && active.channel === installed.channel &&
    (active.channel !== 'stream' || installed.reader === READER)
  get('network').textContent = saved ? 'BSB · Installed offline' : 'BSB · This tab only'
  save.hidden = saved
  save.textContent = installed ? 'Replace offline copy' : 'Install offline'
  update.hidden = !saved
  update.textContent = 'Check for updates'
  pending = undefined
}

// The metadata and bytes replace the old release together, after indexing succeeds.
async function install(snapshot) {
  await saveFile(caches, snapshot, READER, installed)
  const { hash, channel, downloadHash } = snapshot
  installed = { hash, channel, downloadHash, reader: READER }
  if (new URLSearchParams(location.search).get('upgrade') === '1') history.replaceState(null, '', './')
}

save.onclick = async () => {
  busy(true)
  navigator.storage?.persist?.().catch(() => {})
  notice.textContent = 'Saving the reader, Bible and search model…'
  try {
    if (!navigator.serviceWorker.controller) {
      const registration = await navigator.serviceWorker.register('./sw.js')
      const worker = registration.installing ?? registration.waiting ?? registration.active
      if (worker.state !== 'activated') await new Promise((resolve, reject) => {
        worker.onstatechange = () => {
          if (worker.state === 'activated') resolve()
          if (worker.state === 'redundant') reject(Error('Reader installation failed'))
        }
      })
    }
    await install(active)
    reflectInstallation()
    notice.textContent = 'Installed. Reopen this page in the same browser, even offline.'
  } catch (error) {
    notice.textContent = error.name === 'InvalidStateError' ? 'Could not save this version. Reload the reader online and try again.' :
      'Could not save offline. Check your connection and browser storage, then try again.'
  } finally {
    busy(false)
  }
}

update.onclick = async () => {
  busy(true)
  try {
    const channel = active.channel
    if (!pending) {
      notice.textContent = 'Checking for a new Bible file…'
      const releases = await (await request('./releases.json', { cache: 'no-store' })).json()
      const pin = releases[channel]
      if (channel === 'stream' && pin?.reader !== READER) throw Error('Different reader')
      const hash = channel === 'stream' ? pin.hash : pin
      if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Missing release')
      if (hash === installed.hash) {
        notice.textContent = 'Your Bible and topics are up to date.'
        return
      }
      pending = pin
      notice.textContent = `Release ${hash.slice(0, 8)} is available. Update to replace the installed Bible and topics.`
      update.textContent = 'Install update'
      return
    }
    notice.textContent = 'Verifying the update…'
    const snapshot = await release(channel, pending)
    await display({ snapshot, updating: true })
  } catch {
    reflectInstallation()
    notice.textContent = 'Could not verify the update. Your installed Bible is unchanged.'
    if (active.channel === 'stream') {
      const link = element('a', 'Try the latest reader')
      link.href = '?upgrade=1'
      notice.append(' ', link)
    }
  } finally {
    busy(false)
  }
}

get('tools').hidden = get('sourceInfo').hidden = !SOURCES || blind
load.textContent = `${blind ? 'Start comparison' : 'Load Bible and topics'} · ${DATA_MB} MB`
raw.onclick = () => display({ direct: true })
load.onclick = () => display()
get('open').hidden = !BEREAN || blind
get('open').onclick = get('replace').onclick = () => get('file').click()
get('file').onchange = async event => {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  busy(true)
  try {
    const zip = (await file.slice(0, 2).text()) === 'PK'
    const expected = [RELEASES.stream]
    if (installed?.channel === 'stream') expected.push(installed)
    const snapshot = zip ? await openStream(file, expected, CATALOG) : await openFile(file, RELEASES, installed)
    await display({ snapshot })
  } catch {
    get(active ? 'notice' : 'status').textContent = 'Unrecognized or damaged Bible file. Choose a verified BSB export from this preview.'
  } finally {
    busy(false)
  }
}

if (BEREAN && 'caches' in window) {
  busy(true)
  get('intro').hidden = true
  installedFile(caches).then(async response => {
    if (!response) return
    const hash = response.headers.get('X-Hash')
    const channel = response.headers.get('X-Source')
    const reader = response.headers.get('X-Reader')
    installed = { hash, channel, reader }
    if (new URLSearchParams(location.search).get('upgrade') === '1') {
      get('status').textContent = 'Load a preview, then choose Replace offline copy to switch readers.'
      return
    }
    const file = await response.blob()
    const snapshot = channel === 'stream' ? await openStream(file, [installed], CATALOG) : await openFile(file, { [channel]: hash })
    installed.downloadHash = snapshot.downloadHash
    await display({ snapshot })
  }).catch(() => {
    get('status').textContent = 'Could not read the offline copy. Load again or open a verified file.'
  }).finally(() => {
    get('intro').hidden = !!active
    busy(false)
  })
}

async function display({ snapshot, updating = false, direct = false } = {}) {
  busy(true)
  const status = get(active ? 'notice' : 'status')
  status.textContent = direct ? 'Reading Berean’s text and spreadsheet on this device…' : 'Checking Bible and preparing search…'
  let worker, importer
  try {
    const manifest = BEREAN ? { ...CATALOG } : await (await request('./topics.json')).json()
    if (manifest.format !== (BEREAN ? 2 : 1)) throw Error('Unexpected topic format')
    if (direct) importer = new Worker(new URL('./import-worker.mjs', import.meta.url), { type: 'module' })
    async function read() {
      if (snapshot) return snapshot
      if (direct) {
        const { scripture, entries, importMs } = await run(importer, manifest)
        const file = await compress(serialize(manifest, scripture, entries, 'berean'))
        return { ...await openFile(file, RELEASES), importMs }
      }
      if (BEREAN) return RELEASES.stream ? release('stream', RELEASES.stream) : release('ao', RELEASES.ao)
      const [scripture, entries] = await Promise.all([unpack(manifest.scripture), unpack(manifest.all)])
      return { scripture, entries }
    }
    const [data, wasm, vocabulary, weights] = await Promise.all([
      read(),
      request(BEREAN ? `./tiny.wasm?reader=${READER}` : './tiny.wasm').then(r => r.arrayBuffer()),
      BEREAN && unpack(manifest.model.vocabulary, 'text'), BEREAN && unpack(manifest.model.weights, 'arrayBuffer'),
    ])
    importer?.terminate()
    const { scripture, entries, importMs, index } = data
    if (BEREAN) manifest.revision = scripture.revision
    const directory = data.directory ?? openTopics(manifest, scripture, entries)
    worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' })
    const { lexicalMs, topicMs } = await run(worker,
      { wasm, vocabulary, weights, bits: manifest.model?.bits, text: scripture.text, index, titles: directory.titles.map(t => t.title) },
      [wasm, weights, index?.data.buffer, index?.vectors.buffer].filter(Boolean))
    if (BEREAN) {
      if (updating) await install(data)
      const { file, hash, channel } = data
      get('provider').textContent = channel === 'berean' ? 'Berean source files' : 'AO Lab Free Use Bible API'
      get('provider').href = data.source
      active?.worker.terminate()
      active = { worker, file, hash, channel, downloadHash: data.downloadHash }
      get('library').hidden = blind
      get('edition').textContent = `${get('provider').textContent} · Release ${hash.slice(0, 8)}`
      const download = get('download')
      if (download.href) URL.revokeObjectURL(download.href)
      const exported = data.download ?? file
      download.href = URL.createObjectURL(exported)
      download.download = index ? 'bsb-search.zip' : 'berean-bsb.json.gz'
      download.textContent = `Download Bible + topics · ${(exported.size / 1e6).toFixed(2)} MB`
      if (!blind) reflectInstallation()
      notice.textContent = installed && !save.hidden ? 'Preview only. Replace the offline copy to keep this file.' : ''
      if (updating) notice.textContent = 'Updated. Your new Bible and topics are ready offline.'
    }
    const links = directory.titles.reduce((n, topic) => n + topic.links.length, 0)
    get('version').textContent = `${manifest.date ?? manifest.source} · ${directory.size.toLocaleString('en')} topics · ${links.toLocaleString('en')} passage links · BSB ${manifest.revision.slice(0, 12)}`
    get('timings').textContent = index ? `Opened the local word index in ${lexicalMs} ms. Chapters load on demand. AI starts with the first topic search.` :
      (direct ? `Imported text and verified topic links in ${importMs} ms. ` : '') +
      `Built on this device: word index in ${lexicalMs} ms` + (BEREAN ? ` and ${directory.size.toLocaleString('en')} topic vectors in ${topicMs} ms.` : '.')
    get('intro').hidden = true
    get('lab').hidden = false
    if (blind) startTrial({ scripture, directory, worker, passage, get, button, element })
    else {
      query.value = ''
      start(scripture, directory, worker)
      query.oninput()
    }
  } catch (error) {
    importer?.terminate()
    worker?.terminate()
    if (updating) throw error
    console.error(error)
    status.textContent = direct ? 'Could not import the source files. Retry or load the compact version.' : 'Could not prepare search. Check the Bible file or connection and try again.'
  } finally {
    busy(false)
  }
}

function element(tag, text = '') {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

function button(title, action) {
  const node = element('button', title)
  node.dataset.variant = 'outline'
  node.onclick = action
  return node
}

function passage({ refs, names, text }, { start, end }) {
  const [book, chapter, verse] = refs[start].split('.')
  const [, lastChapter, lastVerse] = refs[end].split('.')
  const suffix = chapter === lastChapter ? lastVerse : `${lastChapter}:${lastVerse}`
  const article = element('article')
  article.append(element('h3', `${names[book]} ${chapter}:${verse}${start === end ? '' : `–${suffix}`}`))
  function verses(from, to) {
    const p = element('p')
    for (let i = from; i <= to; i++) {
      const [, c, v] = refs[i].split('.')
      p.append(element('sup', chapter === lastChapter ? v : `${c}:${v}`), ` ${text[i]} `)
    }
    return p
  }
  article.append(verses(start, end))
  let from = start, to = end
  while (from > 0 && refs[from - 1].startsWith(`${book}.${chapter}.`)) from--
  while (refs[to + 1]?.startsWith(`${book}.${lastChapter}.`)) to++
  if (from !== start || to !== end) {
    const details = element('details')
    details.append(element('summary', chapter === lastChapter ? 'Read full chapter' : 'Read full chapters'))
    details.ontoggle = () => {
      if (details.open && !details.querySelector('p')) details.append(verses(from, to))
    }
    article.append(details)
  }
  return article
}

function start(scripture, directory, worker) {
  const count = get('count'), examples = get('examples')
  let id = 0, view = 0
  function search(value) {
    query.value = value
    query.focus()
    render()
  }
  function select(topic) {
    choices.replaceChildren(button('Back to results', () => search(query.value)))
    show(directory.passages(topic), topic.title)
    choices.firstChild.focus()
    query.scrollIntoView({ block: 'center' })
  }
  const chip = topic => button(topic.title, () => select(topic))
  function show(links, label) {
    const current = ++view
    count.textContent = ''
    results.replaceChildren()
    async function more(offset) {
      const batch = links.slice(offset, offset + 8)
      let source = scripture
      try {
        if (scripture.page) source = await scripture.page(batch)
      } catch {
        if (current === view) count.textContent = 'Could not read this chapter. Reopen a verified Bible file.'
        return
      }
      if (current !== view || query.oninput !== render) return
      count.textContent = label
      const page = batch.map(link => {
        const article = passage(source, link)
        const related = element('details')
        related.className = 'related'
        related.append(element('summary', 'Related topics'))
        related.ontoggle = () => {
          if (!related.open || related.childElementCount > 1) return
          const topics = directory.titles.filter(t => t.links.some(l => l.start <= link.end && l.end >= link.start))
          related.append(...(topics.length ? topics.map(chip) : [element('small', 'No indexed topics for this passage.')]))
        }
        article.append(related)
        return article
      })
      results.append(...page)
      if (offset + page.length < links.length) results.append(button('More passages', event => {
        event.currentTarget.remove()
        more(offset + page.length)
      }))
      if (offset) {
        page[0].tabIndex = -1
        page[0].focus()
      }
    }
    more(0)
  }
  function render() {
    id++
    view++
    const value = query.value.trim()
    examples.hidden = !!value
    choices.replaceChildren()
    results.replaceChildren()
    count.textContent = ''
    if (!value) return
    const ref = reference(value, scripture.refs)
    if (ref) return show(ref, ref.length ? 'Berean Standard Bible' : 'Passage unavailable. Try a single chapter or a shorter range.')
    worker.postMessage({ id, query: value })
  }
  worker.onmessage = ({ data }) => {
    if (data.id !== id) return
    if (data.error) {
      count.textContent = 'Could not search. Try a Bible reference or reopen the Bible file.'
      return
    }
    const { rows, matches, corrections, preview, exact, alternatives } = data
    const topics = matches.map(i => directory.titles[i])
    const words = rows.map(start => ({ start, end: start }))
    const wordLabel = corrections ? `Showing results for “${corrections[0]}”` : exact ? 'Exact words' : 'All words, in any order'
    if (corrections) choices.append(...corrections.map(term => button(term, () => search(term))))
    const shortcut = directory.shortcut(query.value.trim())
    if (shortcut && !topics.includes(shortcut)) choices.append(chip(shortcut))
    if (topics.length) {
      const merged = combine(topics)
      function toggle(combined) {
        switcher.textContent = combined ? 'Show word matches' : 'Combine topics'
        switcher.onclick = () => toggle(!combined)
        if (combined) show(merged, `From ${topics.length} AI-suggested ${topics.length === 1 ? 'topic' : 'topics'} · Berean Bible Index`)
        else show(words, words.length ? wordLabel : 'Possible topics · Choose one to explore')
      }
      const switcher = button('', null)
      if (words.length && topics.length > 1) choices.append(switcher)
      choices.append(...topics.map(chip))
      toggle(preview && !words.length)
    } else if (alternatives?.length) {
      show([], 'No close match. Search Scripture for a word instead:')
      choices.append(...alternatives.map(term => button(term, () => search(term))))
    } else show(words, words.length ? wordLabel : 'No close match. Try another phrase.')
    const titles = directory.browse(query.value).filter(t => !topics.includes(t) && t !== shortcut)
    if (titles.length) choices.append(button(`Browse topics (${titles.length})`, event => {
      view++
      event.currentTarget.remove()
      choices.append(...titles.slice(0, 40).map(chip))
      count.textContent = titles.length > 40 ? 'Showing 40 topics. Type more to narrow the list.' : 'Choose a topic'
      results.replaceChildren()
      choices.firstChild.focus()
    }))
  }
  const samples = BEREAN ? ['I feel alone', 'love your enemies', 'John 3:16'] : ['peace', 'love your enemies', 'John 3:16']
  examples.replaceChildren(...samples.map(s => button(s, () => search(s))))
  query.oninput = render
  if (matchMedia('(pointer: fine)').matches) query.focus()
}
