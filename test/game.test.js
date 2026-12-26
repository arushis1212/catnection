import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_STOPS, addMiss, addStop, createGame, isGame, rematchResult, scoreOf, shareText, takeBack } from '../src/game.js'
import { pointsFor, tierFor } from '../src/points.js'
import { dayNumber, pairForDay } from '../src/daily.js'
import { createClock } from '../src/clock.js'
import { createReferee } from '../src/referee.js'
import { currentStreak, loadDaily, loadStats, nextStreak, recordWin, saveDaily } from '../src/store.js'

const leg = { article: 'A', before: '', label: 'x', after: '' }
const stop = (title, points = 50) => ({ title, points, image: '', leg })
const fresh = () => createGame({ title: 'A' }, { title: 'B' })

test('a timed rematch tracks the highest score without affecting points or saved results', () => {
  const game = addStop(fresh(), { ...stop('C'), reason: 'A specific use' }, leg)
  const before = JSON.stringify(game)
  assert.deepEqual(rematchResult(game), { best: 55, message: '' })
  assert.deepEqual(rematchResult(game, 54), { best: 55, message: 'You beat your best by 1 point!' })
  assert.deepEqual(rematchResult(game, 55), { best: 55, message: 'You matched your best!' })
  assert.deepEqual(rematchResult(game, 70), { best: 70, message: 'Your best is still 70.' })
  assert.equal(JSON.stringify(game), before)
  const loss = { ...game, status: 'lost' }
  assert.equal(rematchResult(loss), null)
  assert.equal(rematchResult(loss, 60).best, 60)
  assert.equal(rematchResult({ ...game, isPeaceful: true }), null)
  assert.equal(rematchResult(fresh()), null)
})

test('famous things score low and obscure ones score high', () => {
  assert.equal(pointsFor(50000), 10)
  assert.equal(pointsFor(5), 100)
  assert.ok(pointsFor(300) > pointsFor(3000))
  assert.equal(pointsFor(undefined), 50)
  assert.notEqual(tierFor(10).name, tierFor(100).name)
})

test('reaching the destination wins with the average of the stops', () => {
  const game = addStop(addStop(fresh(), stop('P', 20)), stop('Q', 80), leg)
  assert.equal(game.status, 'won')
  assert.equal(scoreOf(game), 50)
})

test('three misses lose the game and never change the original', () => {
  const start = fresh()
  const lost = addMiss(addMiss(addMiss(start)))
  assert.equal(lost.status, 'lost')
  assert.equal(start.lives, 3)
})

test('running out of line loses a sprint', () => {
  const game = Array.from({ length: MAX_STOPS }).reduce((g, _, i) => addStop(g, stop(`S${i}`)), { ...fresh(), sprint: true })
  assert.equal(game.status, 'lost')
})

test('taking a photo down costs a life, and the last one cannot be spent', () => {
  const back = takeBack(addStop(fresh(), stop('P')))
  assert.deepEqual([back.stops.length, back.lives], [0, 2])
  const last = { ...addStop(fresh(), stop('P')), lives: 1 }
  assert.equal(takeBack(last), last)
})

test('share text gives no stops away', () => {
  const text = shareText(addStop(fresh(), stop('Secret', 90), leg), '#3', 'https://x.test/')
  assert.ok(text.includes('#3') && text.includes('90') && !text.includes('Secret'))
})

test('rejects damaged saved games', () => {
  assert.ok(isGame(JSON.parse(JSON.stringify(addStop(fresh(), stop('P'))))))
  for (const bad of [null, {}, { ...fresh(), stops: 'x' }, { ...fresh(), lives: 99 }]) assert.ok(!isGame(bad))
})

test('everyone gets the same pair on the same local day', () => {
  assert.equal(dayNumber(new Date(2026, 11, 24, 0, 1)), 1)
  assert.equal(dayNumber(new Date(2026, 11, 25, 23, 59)), 2)
  assert.deepEqual(pairForDay(1), pairForDay(1))
  assert.notDeepEqual(pairForDay(1), pairForDay(2))
})

test('streaks continue on consecutive days only', () => {
  assert.equal(nextStreak({ streak: 4, lastWin: 9 }, 10), 5)
  assert.equal(nextStreak({ streak: 4, lastWin: 8 }, 10), 1)
  assert.equal(nextStreak({ streak: 4, lastWin: 10 }, 10), 4)
})

const page = (title, targets = [], text = '') => ({
  title, aliases: [], description: '', text, links: targets.map((t) => ({ target: t, before: 'See ', label: t, after: '.', cost: 3 })),
})
const refereeFor = (pages) => createReferee({
  lookup: async (t) => ({ title: t, isExact: t !== 'Typo' }),
  otherMeanings: async () => [],
  sharedSources: async () => [],
  fetchPages: async (ts) => ts.map((t) => pages[t]),
  describe: async (ts) => new Map(ts.map((t) => [t, { title: t, image: '', description: '', views: 100 }])),
})

test('accepts a linked stop and notices when it reaches the end', async () => {
  const referee = refereeFor({ A: page('A', ['P']), P: page('P'), B: page('B', ['P']) })
  const call = await referee(fresh(), 'P')
  assert.equal(call.kind, 'stop')
  assert.equal(call.stop.title, 'P')
  assert.equal(call.arrival.article, 'B')
})

test('rejects unlinked stops, and does not charge for repeats', async () => {
  const referee = refereeFor({ A: page('A'), P: page('P'), B: page('B') })
  assert.equal((await referee(fresh(), 'P')).kind, 'miss')
  assert.equal((await referee(fresh(), 'A')).kind, 'repeat')
})

test('typing the destination works only when the last stop links to it', async () => {
  const referee = refereeFor({ A: page('A', [], 'I like B1 things.'), B: page('B') })
  assert.equal((await referee(fresh(), 'B')).kind, 'miss')
})

test('asks before judging a guess it had to search for', async () => {
  assert.equal((await refereeFor({})(fresh(), 'Typo')).kind, 'unsure')
})

test('a streak goes quiet after a missed day', () => {
  assert.equal(currentStreak({ streak: 9, lastWin: 5 }, 6), 9)
  assert.equal(currentStreak({ streak: 9, lastWin: 5 }, 7), 0)
})

test('an old tab cannot undo a finished day or break the streak', () => {
  const kept = new Map()
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  const lost = { ...fresh(), lives: 0, status: 'lost' }
  assert.equal(saveDaily(4, lost), true)
  assert.equal(saveDaily(4, addStop(fresh(), stop('P'), leg)), false)
  assert.equal(loadDaily(4).status, 'lost')
  recordWin(5, 60)
  recordWin(6, 50)
  recordWin(5, 90)
  assert.deepEqual(loadStats(), { streak: 2, lastWin: 6, best: 60 })
})

test('countries and dates are refused without costing anything', async () => {
  const referee = refereeFor({ A: page('A', ['Vietnam', 'China', '1963']), B: page('B', ['Vietnam', 'China', '1963']) })
  for (const title of ['Vietnam', 'China', '1963']) assert.equal((await referee(fresh(), title)).kind, 'refused')
})

function fakeClock() {
  const state = { time: 0, tick: null, ends: 0, seconds: null }
  const clock = createClock({
    seconds: 45, onTick: (_, s) => { state.seconds = s }, onEnd: () => { state.ends += 1 },
    now: () => state.time, every: (fn) => { state.tick = fn; return 1 }, cancel: () => { state.tick = null },
  })
  const pass = (ms) => { state.time += ms; state.tick?.() }
  return { state, clock, pass }
}

test('the clock ends once, after its full time', () => {
  const { state, clock, pass } = fakeClock()
  clock.resume()
  pass(44000)
  assert.deepEqual([state.seconds, state.ends], [1, 0])
  pass(1000)
  pass(1000)
  assert.equal(state.ends, 1)
})

test('time does not run while the clock is paused', () => {
  const { state, clock, pass } = fakeClock()
  clock.resume()
  pass(10000)
  clock.pause()
  pass(60000)
  clock.resume()
  assert.deepEqual([state.seconds, state.ends], [35, 0])
  clock.restart()
  assert.equal(state.seconds, 45)
})
