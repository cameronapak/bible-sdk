import { combine } from './retrieve.mjs'

export function startTrial({ scripture, directory, worker, passage, get, button, element }) {
  const prompts = ['I feel alone', 'I am scared', 'I need peace', 'I feel hopeless', 'How can I forgive', 'I feel lonely']
  const query = get('query'), results = get('passages'), count = get('count')
  const ratings = []
  let round = 0, id = 0

  function reveal() {
    worker.terminate()
    query.form.hidden = true
    get('title').textContent = 'Your ratings'
    count.textContent = `${ratings.length} of ${prompts.length} rounds rated. Nothing was sent.`
    results.replaceChildren()
    for (const { prompt, lists } of ratings) {
      results.append(element('h3', prompt))
      for (const list of lists) results.append(element('small', `${list.side} · ${list.method} · Relevance: ${list.relevance} · Would share: ${list.share}`))
    }
    if (ratings.length) {
      const download = element('a', 'Download ratings with prompts and references')
      download.download = 'bsb-ratings.json'
      download.href = URL.createObjectURL(new Blob([JSON.stringify({ revision: scripture.revision, ratings })], { type: 'application/json' }))
      results.append(download)
    }
    get('title').scrollIntoView()
  }

  function next() {
    if (round === prompts.length) return reveal()
    get('title').textContent = `Round ${round + 1} of ${prompts.length}`
    query.value = prompts[round++]
    query.oninput()
    get('title').scrollIntoView()
  }
  query.oninput = () => {
    results.replaceChildren()
    count.textContent = 'Looking for two distinct lists…'
    worker.postMessage({ id: ++id, query: query.value.trim() })
  }
  worker.onmessage = async ({ data }) => {
    if (data.id !== id) return
    const skip = button('Skip round', next)
    function unavailable(reason) {
      if (data.id !== id) return
      count.textContent = `${reason} Change the prompt or skip this round.`
      results.append(skip)
    }
    if (data.error) return unavailable('Could not search.')
    const topics = data.matches.map(i => directory.titles[i])
    const single = topics[0]?.links.slice(0, 3) ?? [], merged = combine(topics).slice(0, 3)
    if (topics.length < 2 || single.length !== 3 || merged.length !== 3 ||
        single.every((l, i) => l.start === merged[i].start && l.end === merged[i].end)) {
      return unavailable('No distinct pair of three passages.')
    }
    let source = scripture
    try {
      if (scripture.page) source = await scripture.page([...single, ...merged])
    } catch {
      return unavailable('Could not read the passages.')
    }
    if (data.id !== id) return
    count.textContent = 'Rate each list separately. Would you share it with someone in this situation?'
    const pair = [{ method: 'Single topic', links: single }, { method: 'Combined topics', links: merged }]
    if (Math.random() < 0.5) pair.reverse()
    const save = button(round === prompts.length ? 'Save and reveal' : 'Save and continue', () => {
      ratings.push({ prompt: query.value.trim(), topics: topics.map(t => t.title), lists })
      next()
    })
    save.disabled = true
    const lists = pair.map(({ method, links }, i) => {
      const side = i ? 'B' : 'A'
      const list = { side, method, refs: links.map(l => [scripture.refs[l.start], scripture.refs[l.end]]) }
      const section = element('section')
      section.className = 'trial'
      section.append(element('h2', `List ${side}`), ...links.map(l => passage(source, l)))
      function rate(key, name, options) {
        const label = element('label', name), select = element('select')
        select.append(new Option('Choose…', ''), ...options.map(o => new Option(o, o)))
        select.onchange = () => {
          list[key] = select.value
          save.disabled = !lists.every(l => l.relevance && l.share)
        }
        label.append(select)
        section.append(label)
      }
      rate('relevance', 'Relevance', ['Low', 'Mixed', 'High'])
      rate('share', 'Would you share?', ['No', 'Unsure', 'Yes'])
      results.append(section)
      return list
    })
    results.append(save, skip)
  }
  next()
}
