import { LINE_COLORS, drawRoutes, drawWaiting } from './map-view.js'
import { countDegrees, drawRoute } from './route-view.js'
import { connect } from './search.js'
import { createWiki } from './wiki.js'

const PAIRS = [
  ['JFK', 'matcha'], ['Shrek', 'Roman Empire'], ['Crocs', 'Napoleon'], ['Pad thai', 'Tetris'], ['Taylor Swift', 'black hole'],
  ['IKEA', 'Mozart'], ['Beyoncé', 'the Moon'], ['Pickleball', 'Cleopatra'], ['Roomba', 'Shakespeare'], ['Flamingo', 'Wi-Fi'],
  ['Garfield', 'penicillin'], ['Dolly Parton', 'sourdough'], ['Hot dog', 'Leonardo da Vinci'], ['Capybara', 'NASA'],
]
const $ = (id) => document.getElementById(id)
const ui = {
  form: $('trip'), from: $('from'), to: $('to'), status: $('status'), map: $('map'), route: $('route'),
  bullet: $('bullet'), headline: $('headline'), again: $('again'), surprise: $('surprise'), submit: $('trip').querySelector('button'),
}

let result = null
let selected = 0
let currentSearch = null

const typed = () => [ui.from.value.trim(), ui.to.value.trim()]

function showSign(count, color) {
  ui.bullet.textContent = count
  ui.headline.textContent = `${count === 1 ? 'degree' : 'degrees'} of separation`
  document.querySelector('.sign').style.setProperty('--line', color)
}

function showStatus(message, isError = false) {
  ui.status.textContent = message
  ui.status.classList.toggle('error', isError)
}

function drawIdle(isSearching = false) {
  const [from, to] = typed()
  drawWaiting(ui.map, from || 'This', to || 'That', isSearching)
}

function select(index, isNew = false) {
  selected = index
  showSign(countDegrees(result.routes[index]), LINE_COLORS[index])
  drawRoutes(ui.map, result, index, select, isNew)
  drawRoute(ui.route, result, index, select)
}

function reset(isSearching = false) {
  result = null
  ui.route.hidden = true
  ui.again.hidden = true
  showSign('x', LINE_COLORS[0])
  drawIdle(isSearching)
}

function setBusy(isBusy) {
  for (const button of [ui.submit, ui.again, ui.surprise]) button.disabled = isBusy
}

function showProgress({ from, to, opened }) {
  drawWaiting(ui.map, from, to, true)
  showStatus(opened ? `Reading the articles around ${from} and ${to}…` : `Opening ${from} and ${to}…`)
}

async function search() {
  const [from, to] = typed()
  if (!from || !to) return
  currentSearch?.abort()
  const controller = new AbortController()
  currentSearch = controller
  setBusy(true)
  reset(true)
  showStatus('Looking both of them up…')
  try {
    const found = await connect(createWiki({ signal: controller.signal }), from, to, (p) => {
      if (!controller.signal.aborted) showProgress(p)
    })
    if (controller.signal.aborted) return
    result = found
    showStatus(`Read ${found.opened} Wikipedia articles and found ${found.routes.length === 1 ? 'a route' : `${found.routes.length} routes`}.`)
    ui.again.hidden = false
    select(0, true)
  } catch (error) {
    if (controller.signal.aborted) return
    console.error(error)
    reset()
    showStatus(error.message, true)
  } finally {
    if (currentSearch === controller) setBusy(false)
  }
}

function searchAndRemember() {
  const [from, to] = typed()
  if (!from || !to) return
  history.pushState(null, '', `?${new URLSearchParams({ from, to })}`)
  search()
}

/** Repeats the pair on the map, even if the boxes have been edited since. */
function searchAgain() {
  const params = new URLSearchParams(location.search)
  ui.from.value = params.get('from')
  ui.to.value = params.get('to')
  search()
}

function openFromAddress() {
  const params = new URLSearchParams(location.search)
  ui.from.value = params.get('from') ?? ''
  ui.to.value = params.get('to') ?? ''
  if (typed().every(Boolean)) return search()
  currentSearch?.abort()
  setBusy(false)
  reset()
  showStatus('Enter any two things: people, snacks, planets.')
}

function surprise() {
  const others = PAIRS.filter(([from]) => from !== ui.from.value)
  const [from, to] = others[Math.floor(Math.random() * others.length)]
  ui.from.value = from
  ui.to.value = to
  searchAndRemember()
}

ui.form.addEventListener('submit', (event) => { event.preventDefault(); searchAndRemember() })
ui.form.addEventListener('input', () => { if (!result && !ui.submit.disabled) drawIdle() })
ui.again.addEventListener('click', searchAgain)
ui.surprise.addEventListener('click', surprise)
window.addEventListener('popstate', openFromAddress)

let lastWidth = ui.map.clientWidth
new ResizeObserver(() => {
  if (ui.map.clientWidth === lastWidth) return
  lastWidth = ui.map.clientWidth
  if (result) drawRoutes(ui.map, result, selected, select, false)
  else drawIdle(ui.submit.disabled)
}).observe(ui.map)

openFromAddress()
