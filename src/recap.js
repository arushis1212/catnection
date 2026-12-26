import { el } from './dom.js'
import { bestMove, MAX_STOPS, scoreOf } from './game.js'
import { tierFor } from './points.js'
import { drawSteps } from './steps-view.js'
import { examples } from './examples.js'
import { picks } from './picks.js'
import { practice } from './practice.js'

const line = game => [game.from.title, ...game.stops.map(s => s.title), game.to.title]
const MAX_FRAGMENT = 5000

// Opt-in comparison links carry only article titles, locally in the fragment.
// Treat incoming titles as untrusted text. Scores and game state never import.
export function compareLink(game, home) {
  const titles = line(game)
  const fragment = encodeURIComponent(JSON.stringify(titles))
  if (fragment.length > MAX_FRAGMENT || titles.length > 42 || titles.some(t => t.length > 150)) return null
  const params = new URLSearchParams({ from: titles[0], to: titles.at(-1) })
  params.set(game.isPeaceful ? 'peace' : 'play', '1')
  if (game.sprint && !game.isPeaceful) params.set('sprint', '1')
  return home + '?' + params + '#route=' + fragment
}

export function friendRoute(hash, game) {
  if (!hash.startsWith('#route=') || hash.length > MAX_FRAGMENT + 7) return null
  try {
    const titles = JSON.parse(decodeURIComponent(hash.slice(7)))
    if (!Array.isArray(titles) || titles.length < 2 || titles.length > 42 ||
      titles[0] !== game.from.title || titles.at(-1) !== game.to.title ||
      titles.some(t => typeof t !== 'string' || !t || t.length > 150 || /[\x00-\x1f]/.test(t))) return null
    return titles
  } catch {
    return null
  }
}

export function alternative(game) {
  const played = line(game)
  const others = [...examples, ...practice].filter(route => route[0] === played[0] && route.at(-1) === played.at(-1))
  for (const route of others) {
    const i = route.findIndex(t => !played.includes(t))
    if (i > 0) return { route, i }
  }
  return null
}

// The same hidden discovery for everyone who plays this pair. It gives no
// extra points, so an equally creative route is never penalised.
export function featured(game) {
  const pick = picks.find(p => p.from === game.from.title && p.to === game.to.title)
  if (!pick) return null
  const route = examples.find(r => r[0] === pick.from && r.at(-1) === pick.to && r.includes(pick.via))
  if (!route) return null
  const i = route.indexOf(pick.via)
  return { ...pick, route, i, found: game.stops.some(s => s.title === pick.via) }
}

function discovery({ via, fact, source, found, route, i }) {
  const box = el('section', { class: 'discovery' })
  const heading = el('b', {}, found ? 'You found the cat’s pick!' : 'Can you guess the cat’s pick?')
  const path = el('h3', {})
  const fill = word => path.replaceChildren(route[i - 1], ' → ', el('mark', {}, word), ' → ', route[i + 1])
  const reveal = () => {
    if (!found) heading.textContent = 'The cat’s pick'
    fill(via)
    const href = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(source.replaceAll(' ', '_'))
    box.replaceChildren(heading, path, el('p', {}, fact), el('small', {}, 'From ',
      el('a', { href, target: '_blank', rel: 'noopener' }, source)))
    if (!found) box.append(el('details', {}, el('summary', {}, 'See this route'), el('p', {}, route.join(' → '))))
  }
  if (found) reveal()
  else {
    fill('?')
    const hint = el('button', { type: 'button', onclick: () => {
      fill(via.replace(/ \(.+\)$/, '').replace(/(\p{L})[\p{L}\p{M}]+/gu,
        (word, initial) => initial + '·'.repeat(word.length - 1)))
      hint.disabled = true
    } }, 'First letters')
    box.append(heading, path, el('div', { class: 'row small' }, hint,
      el('button', { type: 'button', onclick: reveal }, 'Reveal the pick')))
  }
  return box
}

function moveSummary(s) {
  const heading = el('b', {}, s.title + ' · ' + s.points)
  const valid = Array.isArray(s.breakdown) && s.breakdown.every(row => Array.isArray(row) &&
    typeof row[0] === 'string' && Number.isFinite(row[1]))
  if (!valid) return el('p', {}, heading, ' — ' + s.reason)
  return el('div', { class: 'receipt' }, heading, el('small', {},
    s.breakdown.map(([label, n], i) => label + ' ' + (i && n > 0 ? '+' : '') + n).join(' · ')))
}

export function recap(game, hash) {
  const nodes = []
  const pick = featured(game)
  const best = bestMove(game)
  if (best) {
    const i = game.stops.indexOf(best)
    const from = i ? game.stops[i - 1].title : game.from.title
    const details = el('ol', { class: 'proof' })
    drawSteps(details, [from, best.title], [best.leg])
    nodes.push(el('div', { class: 'highlight' },
      el('b', {}, 'Your best link · ' + tierFor(best.points).name + ' · ' + best.points),
      details))
  }
  const friend = friendRoute(hash, game)
  if (friend) {
    const yours = line(game)
    const same = friend.slice(1, -1).filter(t => yours.includes(t))
    nodes.push(el('div', { class: 'compare' }, el('h3', {}, 'Two ways there'),
      el('b', {}, 'Your route'), el('p', {}, yours.join(' → ')),
      el('b', {}, 'Shared route'), el('p', {}, friend.join(' → ')),
      el('small', {}, same.length ? 'You both found ' + same.join(', ') + '.' : 'No stops in common!')))
  }
  if (pick) nodes.push(discovery(pick))
  const extra = !pick || pick.found ? alternative(game) : null
  if (extra) {
    const { route, i } = extra
    nodes.push(el('details', { class: 'encore' },
      el('summary', {}, 'One more connection? ', el('span', {}, route[i - 1] + ' → ? → ' + route[i + 1])),
      el('p', {}, 'Another way there'), el('p', {}, route.join(' → '))))
  }
  if (game.stops.length && game.stops.every(s => s.reason)) {
    nodes.push(el('details', {}, el('summary', {}, 'How you earned ' + scoreOf(game)),
      ...game.stops.map(moveSummary),
      el('p', {}, '70% average + 30% best link' + (game.stops.length <= MAX_STOPS ? ' + 5 for finishing in five photos or fewer.' : '.'))))
  }
  return nodes
}
