import { el } from './dom.js'
import { bestMove, MAX_STOPS, scoreOf } from './game.js'
import { tierFor } from './points.js'
import { drawSteps } from './steps-view.js'
import { examples } from './examples.js'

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
  const others = examples.filter(route => route[0] === played[0] && route.at(-1) === played.at(-1))
  for (const route of others) {
    const i = route.findIndex(t => !played.includes(t))
    if (i > 0) return { route, i }
  }
  return null
}

export function recap(game, hash) {
  const nodes = []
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
  const extra = alternative(game)
  if (extra) {
    const { route, i } = extra
    nodes.push(el('details', { class: 'encore' },
      el('summary', {}, 'One more connection? ', el('span', {}, route[i - 1] + ' → ? → ' + route[i + 1])),
      el('p', {}, 'Another way there'), el('p', {}, route.join(' → '))))
  }
  if (game.stops.length && game.stops.every(s => s.reason)) {
    nodes.push(el('details', {}, el('summary', {}, 'How you earned ' + scoreOf(game)),
      ...game.stops.map(s => el('p', {}, el('b', {}, s.title + ' · ' + s.points), ' — ' + s.reason)),
      el('p', {}, '70% average + 30% best link' + (game.stops.length <= MAX_STOPS ? ' + 5 for finishing in five photos or fewer.' : '.'))))
  }
  return nodes
}
