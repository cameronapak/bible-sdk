const text = document.getElementById('text')
const button = document.getElementById('study')
let current, timer

export function closeWordSearch() {
  clearTimeout(timer)
  current?.classList.remove('current')
  current = null
  button.hidePopover()
}

function show(word) {
  closeWordSearch()
  if (!word.isConnected || !window.getSelection().isCollapsed) return
  current = word
  word.classList.add('current')
  button.textContent = `Search “${word.textContent}”`
  button.showPopover()
  const { left, width, top, bottom } = word.getBoundingClientRect()
  const x = left + (width - button.offsetWidth) / 2
  button.style.left = `${Math.max(8, Math.min(x, innerWidth - button.offsetWidth - 8))}px`
  const above = top - button.offsetHeight - 6
  button.style.top = `${above > document.querySelector('header').offsetHeight ? above : bottom + 6}px`
}

// Leave enough time to cross the gap between a word and its action.
function leave(event) {
  if (event.pointerType !== 'mouse') return
  clearTimeout(timer)
  timer = setTimeout(closeWordSearch, 180)
}
text.onpointerover = event => {
  if (event.pointerType !== 'mouse' || event.buttons || !event.target.matches('.word')) return
  clearTimeout(timer)
  timer = setTimeout(() => show(event.target), 220)
}
text.onpointerout = leave
button.onpointerenter = () => clearTimeout(timer)
button.onpointerleave = leave
text.onclick = event => {
  if (event.target.matches('.word')) show(event.target)
}
document.addEventListener('pointerdown', event => {
  if (event.target !== button) closeWordSearch()
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeWordSearch()
})
addEventListener('resize', closeWordSearch)
addEventListener('scroll', closeWordSearch)

text.addEventListener('focusin', event => {
  if (event.target.matches('.word:focus-visible')) show(event.target)
})
text.addEventListener('focusout', event => {
  if (event.relatedTarget !== button) closeWordSearch()
})
button.onblur = closeWordSearch
text.onkeydown = event => {
  if (!event.target.matches('.word')) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    show(event.target)
    if (current) button.click()
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    const words = text.getElementsByClassName('word')
    const index = Array.prototype.indexOf.call(words, event.target)
    const next = words[index + (event.key === 'ArrowLeft' ? -1 : 1)]
    if (!next) return
    event.target.removeAttribute('tabindex')
    next.tabIndex = 0
    next.focus()
  }
}

export function enableWordSearch(search) {
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement
    if (parent.closest('.scripture-verse') && !parent.closest('sup, .scripture-heading')) nodes.push(walker.currentNode)
  }
  for (const node of nodes) {
    const parts = node.data.split(/([a-z0-9]+)/i)
    node.replaceWith(...parts.map((part, index) => {
      if (index % 2 === 0) return part
      const word = document.createElement('span')
      word.className = 'word'
      word.textContent = part
      return word
    }))
  }
  text.querySelector('.word')?.setAttribute('tabindex', '0')
  button.onclick = () => { if (current) search(current.textContent) }
}
