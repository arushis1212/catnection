import { preloadMoods } from './art.js'
import { dayNumber, pairForDay, randomPair } from './daily.js'
import { el } from './dom.js'
import { createGame, scoreOf } from './game.js'
import { alignPosts, drawLine } from './line-view.js'
import { layTable, playGame } from './play-view.js'
import { showRoutes } from './routes-view.js'
import { currentStreak, loadDaily, loadStats, recordWin, saveDaily } from './store.js'
import { button, clearLives, clearBoard, markTab, say, ui } from './ui.js'
import { count, startCounting } from './visits.js'
import { createWiki } from './wiki.js'

const HOME = `${location.origin}${location.pathname}`
let view = null
let requests = new AbortController()

/** Leaves whatever is on screen and cancels its unfinished requests. */
function leave(tab) {
  view?.stop()
  view = null
  requests.abort()
  requests = new AbortController()
  markTab(tab)
  ui.pair.hidden = tab !== 'custom'
  clearBoard()
  return createWiki({ signal: requests.signal })
}

const addressFor = (from, to, mode) => `${HOME}?${new URLSearchParams({ from, to, ...(mode ? { [mode]: '1' } : {}) })}`

async function deal(wiki, from, to) {
  const about = await wiki.describe([from, to])
  const card = (name) => ({ title: about.get(name).title, image: about.get(name).image })
  return createGame(card(from), card(to))
}

/** Shows the pair straight away, then starts once the photos arrive. */
async function start(wiki, findPair, onReady, onFail) {
  const { signal } = requests
  try {
    const [from, to] = await findPair()
    const game = await deal(wiki, from, to)
    if (!signal.aborted) onReady(game)
  } catch (error) {
    if (signal.aborted) return
    console.error(error)
    onFail(error)
  }
}

function offerRetry(error, retry) {
  ui.ready.hidden = true
  say(error.message, true)
  ui.done.replaceChildren(button('Try again', retry, true))
  ui.done.hidden = false
}

function showDealing(from, to, label) {
  layTable(label)
  ui.title.textContent = `Get from ${from} to ${to}`
  drawLine(ui.line, [{ title: from, kind: 'end' }, { title: 'Your next stop', kind: 'empty' }, { title: to, kind: 'end' }])
}

function openDaily() {
  const wiki = leave('daily')
  const day = dayNumber()
  const label = `Daily #${day}`
  const [from, to] = pairForDay(day)
  const play = (game, isResumed = false) => {
    view = playGame(wiki, game, {
      label,
      url: HOME,
      isResumed,
      onStep: (step) => count(`/daily/${step}`),
      onChange: (next) => {
        const isSaved = saveDaily(day, next)
        if (isSaved && next.status === 'won') recordWin(day, scoreOf(next))
        return isSaved
      },
      endNote: (ended) => {
        const stats = loadStats()
        const streak = ended.status === 'won' ? currentStreak(stats, day) : 0
        const record = streak ? `Streak: ${streak}. Best score: ${stats.best}. ` : ''
        return `${record}New pair at midnight.`
      },
      onAnswer: () => go(addressFor(from, to)),
      onNext: openRandom,
    })
  }
  const saved = loadDaily(day)
  if (saved) return play(saved, true)
  showDealing(from, to, label)
  // The day can start without photos, with letters in the frames. That keeps a slow Wikipedia
  // from spoiling it, and search engines never get the photos: Wikipedia keeps robots out of them.
  const playWithoutPhotos = () => play(createGame({ title: from }, { title: to }))
  return start(wiki, async () => [from, to], play, playWithoutPhotos)
}

/** `kind` says where the pair came from: a challenge link, the random button or the form. */
function openGame(from, to, { kind, tab }) {
  const wiki = leave(tab)
  const label = 'Just for fun'
  showDealing(from, to, label)
  const findPair = async () => {
    const pair = await Promise.all([wiki.resolve(from), wiki.resolve(to)])
    if (pair[0] === pair[1]) throw new Error(`Those are the same thing on Wikipedia (${pair[0]}). Zero degrees!`)
    return pair
  }
  return start(wiki, findPair, (game) => {
    const url = addressFor(game.from.title, game.to.title, 'play')
    view = playGame(wiki, game, {
      label,
      url,
      onStep: (step) => count(`/${kind}/${step}`),
      onChange: () => true,
      endNote: () => 'Share it to challenge someone with the same pair.',
      onAnswer: () => go(addressFor(game.from.title, game.to.title)),
      onNext: openRandom,
    })
  }, (error) => offerRetry(error, () => openGame(from, to, { kind, tab })))
}

function openRandom() {
  const [from, to] = randomPair(ui.title.dataset.from)
  ui.title.dataset.from = from
  go(addressFor(from, to, 'play'), { kind: 'random', tab: 'random' })
}

function openRoutes(from, to) {
  const wiki = leave('custom')
  view = showRoutes(wiki, from, to, { onPlay: () => go(addressFor(from, to, 'play'), { kind: 'own-pair' }) })
}

function openCustom() {
  const draw = () => drawLine(ui.line, [{ title: 'This', kind: 'empty' }, { title: 'That', kind: 'empty' }])
  leave('custom')
  clearLives()
  ui.title.textContent = 'What are we connecting?'
  draw()
  view = { redraw: draw, stop: () => {} }
  ui.tag.textContent = 'Pick two things, then play it or skip to the answer.'
  ui.from.focus({ preventScroll: true })
}

/** Opens whatever the address describes. A game nobody here asked for came from a challenge link. */
function openAddress() {
  const { kind = 'challenge', tab = 'custom' } = history.state ?? {}
  const params = new URLSearchParams(location.search)
  const from = params.get('from')?.trim()
  const to = params.get('to')?.trim()
  // Visits are counted here and not in the functions below, which also run on "Try again".
  if (params.has('make')) {
    count('/make-your-own')
    return openCustom()
  }
  if (!from || !to) {
    count('/daily')
    return openDaily()
  }
  ui.from.value = from
  ui.to.value = to
  if (params.has('play')) {
    count(`/${kind}`)
    return openGame(from, to, { kind, tab })
  }
  count('/answer')
  return openRoutes(from, to)
}

function go(url, state = {}) {
  history.pushState(state, '', url)
  scrollTo({ top: 0 })
  openAddress()
}

ui.daily.addEventListener('click', () => go(HOME))
ui.random.addEventListener('click', openRandom)
ui.custom.addEventListener('click', () => go(`${HOME}?make=1`))
ui.pair.addEventListener('submit', (event) => {
  event.preventDefault()
  const [from, to] = [ui.from.value.trim(), ui.to.value.trim()]
  if (from && to) go(addressFor(from, to, event.submitter?.value === 'routes' ? '' : 'play'), { kind: 'own-pair' })
})
addEventListener('popstate', openAddress)

let lastWidth = ui.line.clientWidth
new ResizeObserver(() => {
  alignPosts(ui.line)
  if (ui.line.clientWidth === lastWidth) return
  lastWidth = ui.line.clientWidth
  view?.redraw()
}).observe(document.body)

// Every game is one page to search engines. This is added here and not in the HTML because
// some chat apps would follow it, and swap a challenge link for the home page.
document.head.append(el('link', { rel: 'canonical', href: HOME }))

startCounting()
openAddress()
preloadMoods()
