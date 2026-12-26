import { tierFor } from './points.js'

export const MAX_LIVES = 3
export const MAX_STOPS = 5
const DIRECT_SCORE = 10

export const createGame = (from, to) => ({ from, to, stops: [], lives: MAX_LIVES, status: 'playing', arrival: null, isPeaceful: false })

/** Tells one line from another by its stops. Wikipedia titles never contain a "|". */
export const lineOf = (game) => game.stops.map((s) => s.title).join('|')

/**
 * The same line in peace mode: misses are free, photos never run out, and every kitten
 * is awake. `startedAs` remembers which line it was carried over from.
 */
export const inPeace = (game) => ({ ...game, isPeaceful: true, lives: MAX_LIVES, status: 'playing', startedAs: lineOf(game) })

/** Adds an accepted stop. `arrival` is the sentence tying it to the destination, if any. */
export function addStop(game, stop, arrival = null) {
  const stops = [...game.stops, stop]
  const isFull = game.sprint && !game.isPeaceful && stops.length >= MAX_STOPS
  const status = arrival ? 'won' : isFull ? 'lost' : 'playing'
  return { ...game, stops, arrival, status, missedTitles: [], missedHere: false }
}

export const arrive = (game, arrival) => ({ ...game, arrival, status: 'won' })

export function addMiss(game, title) {
  if (game.isPeaceful) return { ...game, missedHere: true }
  const missed = game.missedTitles ?? []
  if (title && missed.includes(title)) return game
  const lives = game.lives - 1
  const missedTitles = lives && title ? [...missed, title] : lives ? missed : []
  return { ...game, lives, missedTitles, missedHere: true, status: lives > 0 ? 'playing' : 'lost' }
}

export const canTakeBack = (game) => game.status === 'playing' && game.stops.length > 0 && (game.isPeaceful || game.lives > 1)

export function takeBack(game) {
  if (!canTakeBack(game)) return game
  return { ...game, stops: game.stops.slice(0, -1), missedTitles: [], missedHere: false, lives: game.isPeaceful ? game.lives : game.lives - 1 }
}

export const bestMove = game => game.stops.reduce((best, s) =>
  !best || s.points > best.points ? s : best, null)

export function scoreOf({ status, stops }) {
  if (status !== 'won') return 0
  if (!stops.length) return DIRECT_SCORE
  const average = stops.reduce((sum, s) => sum + s.points, 0) / stops.length
  // Keep saved results scored under the previous rules intact.
  if (!stops.every(s => s.reason)) return Math.round(average)
  const bonus = stops.length <= MAX_STOPS ? 5 : 0
  return Math.min(100, Math.round(0.7 * average + 0.3 * bestMove({ stops }).points + bonus))
}

export const degreesText = (n) => `${n} ${n === 1 ? 'degree' : 'degrees'}`

// Only compare timed attempts in this run of the same pair. No extra
// storage, daily attempts or changes to the score of an individual round.
export function rematchResult(game, target = 0) {
  if (game.isPeaceful || game.status === 'playing') return null
  const score = scoreOf(game)
  const best = Math.max(score, target)
  if (!best) return null
  const gain = score - target
  const message = !target ? '' : gain > 0 ? `You beat your best by ${gain} ${gain === 1 ? 'point' : 'points'}!` :
    gain === 0 ? 'You matched your best!' : `Your best is still ${target}.`
  return { best, message }
}

export function shareText(game, label, url) {
  if (game.sprint && !game.isPeaceful) {
    label += ' · Sprint'
    const challenge = new URL(url)
    challenge.searchParams.set('sprint', '1')
    url = challenge.href
  }
  const squares = game.stops.map((s) => tierFor(s.points).square).join('')
  const result = game.status === 'won'
    ? `${scoreOf(game)} points in ${degreesText(game.stops.length + 1)}`
    : game.lives ? 'Out of photos' : 'All my kittens fell asleep'
  const kittens = game.isPeaceful ? '' : '🐱'.repeat(game.lives)
  return [`Catnection ${label}`.trim(), `${game.from.title} → ${game.to.title}`, `${squares} ${kittens}`.trim(), result, url].join('\n')
}

/** Checks a game read back from storage, which may be old or edited. */
export function isGame(value) {
  const isCard = (card) => typeof card?.title === 'string'
  return isCard(value?.from) && isCard(value?.to) && Array.isArray(value.stops)
    && (value.missedHere === undefined || typeof value.missedHere === 'boolean')
    && (value.missedTitles === undefined || Array.isArray(value.missedTitles) && value.missedTitles.every(t => typeof t === 'string'))
    && value.stops.every((s) => isCard(s) && Number.isFinite(s.points) && typeof s.leg?.label === 'string')
    && Number.isInteger(value.lives) && value.lives >= 0 && value.lives <= MAX_LIVES
    && ['playing', 'won', 'lost'].includes(value.status)
}
