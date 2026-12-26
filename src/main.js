import { preloadMoods } from './art.js'
import { dayNumber, pairForDay } from './daily.js'
import { el } from './dom.js'
import { createGame, lineOf, scoreOf } from './game.js'
import { alignPosts, drawLine, letMousePull } from './line-view.js'
import { layTable, playGame } from './play-view.js'
import { showRoutes } from './routes-view.js'
import { currentStreak, dailyUpdate, keepGoing, loadDaily, loadPeaceful, loadStats, randomPair, recentWins, recordWin, saveDaily, savePeaceful } from './store.js'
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

function showDealing(from, to, label, isPeaceful) {
  layTable(label, isPeaceful)
  ui.title.textContent = `Get from ${from} to ${to}`
  drawLine(ui.line, [{ title: from, kind: 'end' }, { title: 'Your next stop', kind: 'empty' }, { title: to, kind: 'end' }])
}

async function resolvePair(wiki, from, to) {
  const pair = await Promise.all([wiki.resolve(from), wiki.resolve(to)])
  if (pair[0] === pair[1]) throw new Error(`Those are the same thing on Wikipedia (${pair[0]}). Zero degrees!`)
  return pair
}

/** Carries a line on in peace mode, where it can grow until it connects. */
function playInPeace(game, tab) {
  keepGoing(game)
  const comparison = location.hash.startsWith('#route=') ? location.hash : ''
  go(addressFor(game.from.title, game.to.title, 'peace') + comparison, { tab })
  ui.stop.focus({ preventScroll: true })
}

function dailyRecord(day, ended) {
  const stats = loadStats()
  const streak = ended.status === 'won' && stats.lastWin === day ? currentStreak(stats, day) : 0
  const isToday = day === dayNumber()
  const next = isToday ? 'New pair at midnight.' : 'Today’s new pair is ready. Tap Daily to play.'
  const record = streak ? `${streak}-day streak · Best score ${stats.best}` : 'Daily scores'
  const wins = recentWins(day)
  if (!wins.length) return next
  const scores = Array.from({ length: 7 }, (_, i) => {
    const score = wins.find(win => win.day === day - 6 + i)?.score
    const date = new Date()
    date.setDate(date.getDate() - (dayNumber(date) - day) - 6 + i)
    const weekday = date.toLocaleDateString('en', { weekday: 'short' })
    return el('span', {}, i === 6 && isToday ? 'Today' : weekday, el('b', { class: score ? 'won' : '' }, score ?? '–'))
  })
  return el('div', {}, record, el('div', { class: 'week', 'aria-label': 'Last seven daily scores' }, ...scores),
    el('small', {}, next))
}

function openDaily() {
  const wiki = leave('daily')
  const day = dayNumber()
  const label = `Daily #${day}`
  const [from, to] = pairForDay(day)
  const play = (game, isResumed = false) => {
    let shown = isResumed ? game : null
    const catchUp = () => {
      const action = dailyUpdate(day, dayNumber(), shown)
      if (action === 'finish') ui.daily.textContent = 'New daily'
      if (action === 'advance') {
        history.replaceState({}, '', HOME)
        openDaily()
      }
      if (action === 'restore') openDaily()
    }
    const playing = playGame(wiki, game, {
      label,
      url: addressFor(from, to, 'play') + '&daily=' + day,
      welcome: currentStreak(loadStats(), day) ? `Your ${currentStreak(loadStats(), day)}-day streak` : 'Today’s challenge',
      isResumed,
      onStep: (step) => count(`/daily/${step}`),
      onChange: (next) => {
        const isSaved = saveDaily(day, next, shown)
        if (!isSaved && day === dayNumber() && loadDaily(day)) {
          openDaily()
          return false
        }
        shown = next
        if (isSaved && next.status === 'won') recordWin(day, scoreOf(next))
        return isSaved
      },
      endNote: ended => dailyRecord(day, ended),
      onPeace: (line) => playInPeace(line, 'daily'),
      onAnswer: played => go(addressFor(from, to), { played }),
      onNext: () => openRandom(),
    })
    // Local dates account for both 23- and 25-hour days. Focus and pageshow
    // also check for rollover when a background tab's timer was suspended.
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    const timer = setTimeout(catchUp, Math.max(0, midnight - Date.now()))
    const stop = () => {
      clearTimeout(timer)
      ui.daily.textContent = 'Daily'
      playing.stop()
    }
    view = { ...playing, catchUp, stop }
    catchUp()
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
function openGame(from, to, { kind, tab, sprint }) {
  const wiki = leave(tab)
  const label = 'Just for fun'
  showDealing(from, to, label)
  return start(wiki, () => resolvePair(wiki, from, to), (game) => {
    const pair = [game.from.title, game.to.title]
    // A rematch reuses the two starting cards, never another Random draw.
    const play = (isSprint, target = 0) => {
      view?.stop()
      view = playGame(wiki, isSprint ? { ...game, sprint: true } : game, {
        label, target,
        welcome: target ? `Can you beat ${target}?` : isSprint ? 'Five-photo sprint' : 'Ready?',
        url: addressFor(...pair, 'play'),
        onStep: (step) => count(`/${kind}/${step}`),
        onChange: () => true,
        onPeace: (line) => playInPeace(line, tab),
        endNote: () => 'Share it to challenge someone with the same pair.',
        onAnswer: played => go(addressFor(...pair), { played }),
        onRematch: play,
        onNext: () => openRandom(),
      })
      if (target) {
        scrollTo({ top: 0 })
        ui.start.focus()
      }
    }
    play(sprint)
  }, (error) => offerRetry(error, () => openGame(from, to, { kind, tab, sprint })))
}

/** No clock, no lives and no limit. The line is saved as it grows, so it opens where it was left. */
function openPeace(from, to, { tab }) {
  const wiki = leave(tab)
  const label = 'Peace mode'
  const play = (game) => {
    const pair = [game.from.title, game.to.title]
    let shown = game
    const playing = playGame(wiki, game, {
      label,
      url: addressFor(...pair, 'peace'),
      onStep: (step) => count(`/peace/${step}`),
      onChange: (next) => {
        shown = next
        savePeaceful(next)
        return true
      },
      endNote: () => 'Send it to a friend and see if they can do it in fewer.',
      onAnswer: played => go(addressFor(...pair), { played }),
      onNext: () => openRandom('peace'),
    })
    // The same line may have moved on in another tab, and this one should not save over it.
    const catchUp = () => {
      const latest = loadPeaceful(...pair)
      if (!latest || shown.status !== 'playing' || lineOf(latest) === lineOf(shown)) return
      playing.stop()
      play(latest)
    }
    view = { ...playing, catchUp }
  }
  const saved = loadPeaceful(from, to)
  if (saved) return play(saved)
  showDealing(from, to, label, true)
  return start(wiki, () => resolvePair(wiki, from, to), (game) => play(keepGoing(game)),
    (error) => offerRetry(error, () => openPeace(from, to, { tab })))
}

/** `mode` is "play" for the usual game with a timer, or "peace". */
function openRandom(mode = 'play') {
  const [from, to] = randomPair()
  go(addressFor(from, to, mode), { kind: 'random', tab: 'random' })
}

function openRoutes(from, to) {
  const wiki = leave('custom')
  view = showRoutes(wiki, from, to, {
    played: history.state?.played,
    onPlay: () => go(addressFor(from, to, 'play'), { kind: 'own-pair' }),
  })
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
    const sprint = params.get('sprint') === '1'
    // Only the matching, current puzzle can count for today's streak. Past
    // challenges and shared sprints remain playable as independent rounds.
    const today = dayNumber()
    const pair = pairForDay(today)
    if (!sprint && params.get('daily') === String(today) && from === pair[0] && to === pair[1]) {
      count('/daily')
      return openDaily()
    }
    count(`/${kind}`)
    return openGame(from, to, { kind, tab, sprint })
  }
  if (params.has('peace')) {
    count('/peace')
    return openPeace(from, to, { tab })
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
ui.random.addEventListener('click', () => openRandom())
ui.custom.addEventListener('click', () => go(`${HOME}?make=1`))
ui.pair.addEventListener('submit', (event) => {
  event.preventDefault()
  const [from, to] = [ui.from.value.trim(), ui.to.value.trim()]
  if (from && to) go(addressFor(from, to, event.submitter?.value === 'routes' ? '' : 'play'), { kind: 'own-pair' })
})
ui.line.addEventListener('scroll', () => alignPosts(ui.line), { passive: true })
letMousePull(ui.line)
addEventListener('popstate', openAddress)
for (const moment of ['storage', 'focus', 'pageshow']) addEventListener(moment, () => view?.catchUp?.())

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
