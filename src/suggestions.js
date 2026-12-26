import { isTooBroad } from './broad.js'
import { el } from './dom.js'

const fold = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const clean = title => title.replace(/ \([^()]+\)$/, '')

// One substitution, insertion, deletion, or transposition. A loose match to
// a tiny alias can turn a genuinely different guess into an accidental win.
function near(a, b) {
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i)
  if (b.length > a.length) return a.slice(i) === b.slice(i + 1)
  return a.slice(i + 1) === b.slice(i + 1) ||
    a[i] === b[i + 1] && b[i] === a[i + 1] && a.slice(i + 2) === b.slice(i + 2)
}

/** Suggest spellings, never certify a move. Only what the player has typed
 * and the current article can affect ranking. No solutions or goal text. */
export function completions(text, hits, links, played) {
  const key = fold(text)
  if (key.length < 2) return []
  const used = new Set(played.map(fold))
  const candidates = new Map()
  function add(title, label, linked, bonus) {
    if (!title || title.length > 100 || isTooBroad(title) || /[|{}[\]<>]/.test(title)) return
    const full = fold(title)
    if (!full || used.has(full)) return
    const main = fold(clean(title))
    const alias = label && fold(label)
    const exact = key === full || key === main
    const prefix = full.startsWith(key)
    const viaAlias = alias && alias.length >= 4 && key.length >= 4 && alias.startsWith(key)
    if (!prefix && !viaAlias && !near(key, main)) return
    // Keep short prefixes in search order. A few letters should not give
    // away all the links on the page.
    if (linked && key.length < 3 && !exact) return
    const rank = (exact ? 100 : prefix ? 50 : viaAlias ? 40 : 20) +
      (linked ? 16 : 0) + bonus + (key === full ? 6 : 0)
    if ((candidates.get(full)?.rank ?? -1) < rank) candidates.set(full, { title, rank })
  }
  hits.forEach((title, i) => add(title, '', false, Math.max(0, 6 - i)))
  for (const link of links) {
    if (link.isPassing && !fold(link.target).startsWith(key)) continue
    add(link.target, link.label, true, link.isPassing ? 0 : 6)
  }
  return [...candidates.values()].sort((a, b) => b.rank - a.rank || a.title.length - b.title.length)
    .slice(0, 3).map(c => c.title)
}

/** Arrow keys select a spelling. Enter accepts it into the input, leaving
 * submission to the player. Late network replies cannot revive a closed list. */
export function attachSuggestions(input, list, { signal, lookup, context, played }) {
  let timer, version = 0, active = -1
  function clear() {
    clearTimeout(timer)
    version++
    active = -1
    list.replaceChildren()
    list.hidden = true
    input.setAttribute('aria-expanded', 'false')
    input.removeAttribute('aria-activedescendant')
  }
  function choose(value) {
    if (signal.aborted || list.hidden || input.readOnly) return
    input.value = value
    clear()
    input.focus({ preventScroll: true })
  }
  function holdOption(event) {
    if (event.button !== 0) return
    // A Wikimedia reply can land between touching a suggestion and the
    // browser firing click. Keep the chosen row still and the keyboard open.
    version++
    event.preventDefault()
  }
  function refresh(event) {
    clear()
    if (event.isComposing) return
    const text = input.value.trim()
    if (text.length < 2) return
    const request = version
    const render = hits => {
      if (request !== version || signal.aborted || input.readOnly || input.value.trim() !== text || active >= 0) return
      const names = completions(text, hits, context(), played())
      if (names.length === 1 && names[0] === text) names.pop()
      list.replaceChildren(...names.map((title, i) => el('button', {
        id: 'idea-' + i, type: 'button', role: 'option', tabindex: '-1', 'aria-selected': 'false',
        onpointerdown: holdOption, onmousedown: holdOption, onclick: () => choose(title),
      }, title)))
      list.hidden = !names.length
      input.setAttribute('aria-expanded', String(!!names.length))
    }
    timer = setTimeout(async () => {
      render([])
      try { render(await lookup(text)) } catch { /* Local suggestions stay available. */ }
    }, 160)
  }
  input.addEventListener('input', refresh, { signal })
  input.addEventListener('compositionstart', clear, { signal })
  input.addEventListener('compositionend', refresh, { signal })
  input.addEventListener('keydown', event => {
    if (event.isComposing) return
    if (event.key === 'Escape') {
      if (!list.hidden) event.preventDefault()
      return clear()
    }
    if (list.hidden) return
    if (event.key === 'Enter' && active >= 0) {
      event.preventDefault()
      return choose(list.children[active].textContent)
    }
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const options = [...list.children]
    active = event.key === 'ArrowDown' ? (active + 1) % options.length : (active < 1 ? options.length : active) - 1
    options.forEach((node, i) => node.setAttribute('aria-selected', String(i === active)))
    input.setAttribute('aria-activedescendant', options[active].id)
  }, { signal })
  input.addEventListener('blur', e => {
    if (!list.contains(e.relatedTarget)) clear()
  }, { signal })
  signal.addEventListener('abort', clear, { once: true })
  clear()
  return clear
}
