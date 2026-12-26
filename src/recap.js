import { el } from './dom.js'
import { backgroundReference } from './closeness.js'
import { bestMove, MAX_STOPS, scoreOf } from './game.js'
import { tierFor } from './points.js'
import { examples } from './examples.js'
import { picks } from './picks.js'
import { routesFor } from './daily.js'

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
  for (const route of routesFor(played[0], played.at(-1))) {
    if (!game.isPeaceful && (route.includes(game.offLimits) || route.length - 2 > game.photoLimit)) continue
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
  if (!route || (!game.isPeaceful && route.includes(game.offLimits))) return null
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

function tipFor(reason) {
  switch (reason) {
    case 'A defining trait':
      return 'A defining trait is easy to spot. Try a detail that only a fan would remember.'
    case 'Background detail':
    case 'A mention in the text':
      return 'Try a link you can explain in a sentence, like what something is made of or who invented it.'
    case 'In the opening description':
      return 'This link is in the opening description. A less familiar detail can earn more.'
    case 'Repeated in this article':
      return 'This link comes up often. Try a detail that takes you into a new subject.'
    case 'A geographic connection':
      return 'Try a landmark or a neighbourhood for a more specific link.'
    case 'Close neighbours':
    case 'A more specific term':
      return 'These topics are closely related. Try a person or event that connects them to a new subject.'
    default:
      return 'For more points, look for a detail that leads into a different subject.'
  }
}

// The full route already shows the source for every connection. Here, explain
// what the score rewarded without repeating the same quotation above it.
function feedback(game) {
  if (game.arrival && backgroundReference(game.arrival)) {
    const params = new URLSearchParams({ from: game.from.title, to: game.to.title, play: '1' })
    if (game.sprint && !game.isPeaceful) params.set('sprint', '1')
    return el('p', { class: 'move-tip' }, 'Your saved score stands. That last clue would need a stronger link today. ',
      el('a', { href: '?' + params }, 'Try this pair again for fun'))
  }
  const best = bestMove(game)
  if (!best) return el('p', { class: 'move-tip' },
    'Straight to the goal! For more points, try a detour through a person, place or event.')
  if (best.points >= 70 && best.reason) {
    const i = game.stops.indexOf(best)
    const from = i ? game.stops[i - 1].title : game.from.title
    return el('div', { class: 'highlight' },
      el('b', {}, tierFor(best.points).name + ' · ' + best.points + ' points'),
      el('h3', {}, from + ' → ' + best.title), el('p', {}, best.reason))
  }
  return el('p', { class: 'move-tip' },
    el('b', {}, best.title + ' · ' + best.points + ' points'), tipFor(best.reason))
}

function comparison(yours, friend) {
  if (yours.length === friend.length && yours.every((t, i) => t === friend[i])) {
    return el('div', { class: 'compare' }, el('h3', {}, 'You took the same route!'))
  }
  const same = friend.slice(1, -1).filter(t => yours.includes(t))
  return el('div', { class: 'compare' }, el('h3', {}, 'Two ways there'),
    el('b', {}, 'Your route'), el('p', {}, yours.join(' → ')),
    el('b', {}, 'Shared route'), el('p', {}, friend.join(' → ')),
    el('small', {}, same.length ? 'You both found ' + same.join(', ') + '.' : 'No stops in common!'))
}

export function recap(game, hash) {
  const nodes = [feedback(game)]
  const pick = featured(game)
  const friend = friendRoute(hash, game)
  if (friend) nodes.push(comparison(line(game), friend))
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
