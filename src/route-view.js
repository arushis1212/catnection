import { el } from './dom.js'
import { LINE_COLORS } from './map-view.js'

const LINE_NAMES = ['Red line', 'Blue line', 'Green line']
const articleUrl = (title) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
const articleLink = (title) => el('a', { href: articleUrl(title), target: '_blank', rel: 'noopener' }, title)

export const countDegrees = (route) => route.legs.length
const degrees = (n) => `${n} ${n === 1 ? 'degree' : 'degrees'}`

function stopItem(stop, leg, about) {
  const { title, description, image } = about.get(stop)
  const quote = leg ? [
    el('p', { class: 'quote' }, leg.before, el('mark', {}, leg.label), leg.after),
    el('p', { class: 'source' }, 'From ', articleLink(leg.article)),
  ] : []
  const picture = image ? [el('img', { src: image, alt: '', width: 76, height: 76 })] : []
  return el('li', {},
    el('div', {}, el('h2', {}, title), el('p', { class: 'description' }, description), ...quote),
    ...picture)
}

export function drawRoute(root, { routes, about }, selected, onSelect) {
  const route = routes[selected]
  const tabs = routes.map((r, i) => el('button', {
    type: 'button', 'aria-pressed': String(i === selected), '--line': LINE_COLORS[i],
    onclick: () => { onSelect(i); root.querySelectorAll('.tabs button')[i].focus() },
  }, `${LINE_NAMES[i]}, ${degrees(countDegrees(r))}`))
  root.style.setProperty('--line', LINE_COLORS[selected])
  root.replaceChildren(
    ...(routes.length > 1 ? [el('div', { class: 'tabs' }, ...tabs)] : []),
    el('ol', { class: 'stops' }, ...route.stops.map((stop, i) => stopItem(stop, route.legs[i], about))),
  )
  root.hidden = false
}
