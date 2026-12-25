import { drawBow, drawClothespin, drawKitten } from './art.js'
import { el, svg } from './dom.js'

const MIN_CARD = 118
const MAX_CARD = 190
const MIN_GAP = 12
const MAX_GAP = 74
const FRAME_RATIO = 570 / 510
const ROPE_TOP = 26
const MAX_SAG = 34
const TWIST_SPACING = 9
const POSTS_FROM = 900
const POST_SHARE = 0.05
const POST_ROOM = 48
const PHONE_EDGE = 14
const TILTS = [-2, 1.6, -1.2, 2.2, -1.8, 1.2, -1.4]

function place(count, viewWidth) {
  const hasPosts = viewWidth >= POSTS_FROM
  const edge = hasPosts ? viewWidth * POST_SHARE + POST_ROOM : PHONE_EDGE
  const room = viewWidth - edge * 2
  const card = Math.min(MAX_CARD, Math.max(MIN_CARD, room / count - MIN_GAP))
  const gap = Math.min(MAX_GAP, Math.max(MIN_GAP, (room - card * count) / Math.max(1, count - 1)))
  const content = card * count + gap * (count - 1)
  const width = Math.max(viewWidth, content + edge * 2)
  // The rope is tied to the posts, or runs off both sides of a small screen.
  const ropeStart = hasPosts ? viewWidth * POST_SHARE : -30
  const ropeEnd = width - ropeStart
  const sag = Math.min(MAX_SAG, width * 0.035)
  const spots = Array.from({ length: count }, (_, i) => {
    const x = (width - content) / 2 + card / 2 + i * (card + gap)
    const t = (x - ropeStart) / (ropeEnd - ropeStart)
    return { x, y: ROPE_TOP + 4 * sag * t * (1 - t) }
  })
  return { card, width, ropeStart, ropeEnd, sag, spots, height: ROPE_TOP + sag + card * FRAME_RATIO + 34 }
}

/** Short slanted curves all along the rope, like the turns in real twine. */
function twists({ ropeStart, ropeEnd, sag }) {
  const count = Math.floor((ropeEnd - ropeStart) / TWIST_SPACING)
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count
    const x = (ropeStart + t * (ropeEnd - ropeStart)).toFixed(1)
    const y = (ROPE_TOP + 4 * sag * t * (1 - t) + 3).toFixed(1)
    return `M${x} ${y}q5 -1 7 -6`
  }).join('')
}

/** Three strokes make twine: a dark edge, a pale body and slanted twists. */
function rope({ width, height, ropeStart, ropeEnd, sag }) {
  const d = `M${ropeStart} ${ROPE_TOP}Q${width / 2} ${ROPE_TOP + sag * 2} ${ropeEnd} ${ROPE_TOP}`
  return svg('svg', { width, height, 'aria-hidden': 'true' },
    svg('path', { d, class: 'rope edge' }), svg('path', { d, class: 'rope' }), svg('path', { d: twists({ ropeStart, ropeEnd, sag }), class: 'rope twist' }))
}

function photo({ title, image, points, kind = '' }, { x, y }, i, card, isNew) {
  const isEmpty = kind.includes('empty')
  const picture = image
    ? el('img', { src: image, alt: '', class: 'shot', draggable: 'false' })
    : el('span', { class: 'shot', 'aria-hidden': 'true' }, isEmpty ? '?' : title.charAt(0))
  return el('div', {
    class: `photo ${kind}${isNew ? ' new' : ''}`, title, style: `left:${x}px;top:${y}px;animation-delay:${-i * 0.9}s`,
    '--w': `${card}px`, '--tilt': `${TILTS[i % TILTS.length]}deg`,
  }, picture, el('b', {}, el('span', {}, isEmpty ? '' : title)), drawClothespin(),
  ...(kind === 'end' ? [drawBow()] : []),
  ...(points === undefined ? [] : [el('span', { class: 'points' }, String(points))]))
}

/** Pegs the photos to the line. `newest` is the one that drops in, `focus` the one to scroll to. */
export function drawLine(root, cards, { newest = -1, focus = newest } = {}) {
  const plan = place(cards.length, root.clientWidth)
  root.replaceChildren(el('div', { class: 'yard', style: `width:${plan.width}px;height:${plan.height}px` },
    rope(plan), ...cards.map((c, i) => photo(c, plan.spots[i], i, plan.card, i === newest))))
  root.classList.toggle('long', plan.width > root.clientWidth)
  if (focus >= 0) root.scrollLeft = plan.spots[focus].x - root.clientWidth / 2
  alignPosts(root)
}

/** The posts stand outside the scrolling line, so they are told where the rope is, and move along with it. */
export function alignPosts(root) {
  const [left, right] = document.querySelectorAll('.post')
  const pastTheEdge = root.scrollWidth - root.clientWidth - root.scrollLeft
  document.documentElement.style.setProperty('--post-top', `${root.offsetTop - 2}px`)
  left.style.transform = `translateX(${-root.scrollLeft}px)`
  right.style.transform = `translateX(${pastTheEdge}px)`
}

/** Lets a mouse pull a long line along, as a finger already can. */
export function letMousePull(root) {
  let grip = null
  const letGo = () => { grip = null }
  root.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    grip = { x: event.clientX, scrollLeft: root.scrollLeft }
    root.setPointerCapture(event.pointerId)
  })
  root.addEventListener('pointermove', (event) => {
    // A menu can swallow the release, and then the line would stick to the mouse.
    if (!event.buttons) letGo()
    if (grip) root.scrollLeft = grip.scrollLeft + grip.x - event.clientX
  })
  root.addEventListener('pointerup', letGo)
  root.addEventListener('pointercancel', letGo)
}

export function drawLives(root, left, total) {
  const label = `${left} of ${total} kittens still awake`
  if (root.getAttribute('aria-label') === label) return
  root.setAttribute('role', 'img')
  root.setAttribute('aria-label', label)
  root.replaceChildren(...Array.from({ length: total }, (_, i) => drawKitten(i, i < left ? 'awake' : 'asleep')))
}
