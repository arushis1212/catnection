import { el, svg } from './dom.js'
import { layoutMap } from './layout.js'

export const LINE_COLORS = ['var(--red)', 'var(--blue)', 'var(--green)']
const LABEL_GAP = 16
const MAX_LABEL = 190
const VERTICAL_LABEL_INSET = 22

const at = ({ x, y }) => `left:${x}px;top:${y}px`

const endpoint = (side, spot, name) =>
  el('div', { class: `stop end ${side}`, style: at(spot) }, el('span', { class: 'dot' }), el('span', { class: 'name' }, name))

function frame(root, plan, isVertical) {
  root.classList.toggle('vertical', isVertical)
  root.style.height = `${plan.height}px`
}

/** Before a search: two ends and a dotted guess between them. */
export function drawWaiting(root, fromName, toName, isSearching) {
  const plan = layoutMap([{ stops: ['', ''] }], root.clientWidth)
  frame(root, plan, plan.isVertical)
  root.classList.toggle('searching', isSearching)
  root.replaceChildren(
    svg('svg', { 'aria-hidden': 'true' }, svg('path', { class: 'idle', d: plan.lines[0].path })),
    endpoint('from', plan.start, fromName),
    endpoint('to', plan.end, toName),
  )
}

const labelRoom = (plan, line) =>
  Math.min(MAX_LABEL, Math.floor(line.spacing - (plan.isVertical ? VERTICAL_LABEL_INSET : LABEL_GAP)))

export function drawRoutes(root, { routes, about }, selected, onSelect, isNew) {
  const plan = layoutMap(routes, root.clientWidth)
  const nameOf = (stop) => about.get(stop).title
  frame(root, plan, plan.isVertical)
  root.classList.remove('searching')

  const isSelected = (i) => (i === selected ? ' selected' : '')
  const tracks = plan.lines.map((line, i) => svg('path', {
    class: `track${isSelected(i)}${isNew ? ' drawing' : ''}`, d: line.path, pathLength: isNew ? 1 : undefined, '--line': LINE_COLORS[i],
  }))
  const hitAreas = plan.lines.map((line, i) => svg('path', { class: 'hit', d: line.path, onclick: () => onSelect(i) }))
  const stations = plan.lines.flatMap((line, i) => line.stations.map((spot, j) => el('button', {
    type: 'button', class: `stop${isSelected(i)}`, style: at(spot), onclick: () => onSelect(i),
    '--line': LINE_COLORS[i], '--room': `${labelRoom(plan, line)}px`,
  }, el('span', { class: 'dot' }), el('span', { class: 'name', title: nameOf(routes[i].stops[j + 1]) }, nameOf(routes[i].stops[j + 1])))))

  const focused = [...root.querySelectorAll('button.stop')].indexOf(document.activeElement)

  // The selected line goes on top so it stays whole where lines overlap.
  const ordered = [...tracks.filter((_, i) => i !== selected), tracks[selected]]
  root.replaceChildren(
    svg('svg', { 'aria-hidden': 'true' }, ...ordered, ...hitAreas),
    endpoint('from', plan.start, nameOf(routes[0].stops[0])),
    ...stations,
    endpoint('to', plan.end, nameOf(routes[0].stops.at(-1))),
  )
  stations[focused]?.focus({ preventScroll: true })
}
