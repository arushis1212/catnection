import { tierFor } from './points.js'

export const MAX_LIVES = 3
export const MAX_STOPS = 5
const DIRECT_SCORE = 10

export const createGame = (from, to) => ({ from, to, stops: [], lives: MAX_LIVES, status: 'playing', arrival: null })

/** Adds an accepted stop. `arrival` is the sentence tying it to the destination, if any. */
export function addStop(game, stop, arrival = null) {
  const stops = [...game.stops, stop]
  const status = arrival ? 'won' : stops.length >= MAX_STOPS ? 'lost' : 'playing'
  return { ...game, stops, arrival, status }
}

export const arrive = (game, arrival) => ({ ...game, arrival, status: 'won' })

export function addMiss(game) {
  const lives = game.lives - 1
  return { ...game, lives, status: lives > 0 ? 'playing' : 'lost' }
}

export const canTakeBack = (game) => game.status === 'playing' && game.stops.length > 0 && game.lives > 1

export const takeBack = (game) =>
  canTakeBack(game) ? { ...game, stops: game.stops.slice(0, -1), lives: game.lives - 1 } : game

export function scoreOf({ status, stops }) {
  if (status !== 'won') return 0
  if (!stops.length) return DIRECT_SCORE
  return Math.round(stops.reduce((sum, s) => sum + s.points, 0) / stops.length)
}

export const degreesText = (n) => `${n} ${n === 1 ? 'degree' : 'degrees'}`

export function shareText(game, label, url) {
  const squares = game.stops.map((s) => tierFor(s.points).square).join('')
  const result = game.status === 'won'
    ? `${scoreOf(game)} points in ${degreesText(game.stops.length + 1)}`
    : 'Bored all my kittens to sleep'
  return [`Catnection ${label}`.trim(), `${game.from.title} → ${game.to.title}`, `${squares} ${'🐱'.repeat(game.lives)}`.trim(), result, url].join('\n')
}

/** Checks a game read back from storage, which may be old or edited. */
export function isGame(value) {
  const isCard = (card) => typeof card?.title === 'string'
  return isCard(value?.from) && isCard(value?.to) && Array.isArray(value.stops)
    && value.stops.every((s) => isCard(s) && Number.isFinite(s.points) && typeof s.leg?.label === 'string')
    && Number.isInteger(value.lives) && value.lives >= 0 && value.lives <= MAX_LIVES
    && ['playing', 'won', 'lost'].includes(value.status)
}
