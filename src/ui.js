import { drawBasket } from './art.js'
import { el } from './dom.js'

const $ = (id) => document.getElementById(id)

export const ui = Object.fromEntries([
  'daily', 'random', 'custom', 'lives', 'mascot', 'ready', 'start', 'peace', 'clock', 'seconds', 'hurry', 'title', 'tag', 'line', 'guess', 'ask', 'stop', 'ideas', 'say', 'tools', 'undo', 'peek',
  'choices', 'welcome', 'terms', 'remaining', 'detour', 'sprint', 'done', 'steps', 'pair', 'from', 'to', 'rules',
].map((id) => [id, $(id)]))
ui.peg = ui.guess.querySelector('button')

export function say(message, isBad = false) {
  ui.say.textContent = message
  ui.say.classList.toggle('bad', isBad)
}

export const button = (label, onclick, isMain = false) => el('button', { type: 'button', onclick, ...(isMain ? { class: 'go' } : {}) }, label)

export function markTab(active) {
  for (const id of ['daily', 'random', 'custom']) ui[id].setAttribute('aria-pressed', String(id === active))
}

/** Swaps the kitten in the basket, and leaves it alone if the mood is the same. */
export function showMood(mood) {
  if (ui.mascot.dataset.mood === mood) return
  ui.mascot.dataset.mood = mood
  ui.mascot.replaceChildren(drawBasket(mood))
}

export function clearLives() {
  ui.lives.replaceChildren()
  ui.lives.removeAttribute('role')
  ui.lives.removeAttribute('aria-label')
  showMood('happy')
}

/** Clears everything a previous game or answer left behind. */
export function clearBoard() {
  ui.detour.hidden = true
  ui.guess.hidden = true
  ui.ready.hidden = true
  ui.clock.hidden = true
  ui.tools.hidden = true
  ui.done.hidden = true
  ui.choices.hidden = true
  ui.choices.replaceChildren()
  ui.steps.replaceChildren()
  ui.ideas.replaceChildren()
  ui.tag.textContent = ''
  say('')
}
