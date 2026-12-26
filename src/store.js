import { inPeace, isGame, lineOf } from './game.js'
import { PRACTICE_PAIRS } from './daily.js'

const GAME_KEY = 'catnection:daily'
const STATS_KEY = 'catnection:stats'
const WEEK_KEY = 'catnection:week'
const PEACE_KEY = 'catnection:peace'
const PRACTICE_KEY = 'catnection:practice'
const MAX_PEACEFUL = 10
const NO_STATS = { streak: 0, lastWin: 0, best: 0 }

// What the browser would not store, because it is full or blocked.
const unsaved = new Map()

/** Private windows can block storage; the game still works, it just forgets when the page closes. */
function read(key) {
  if (unsaved.has(key)) return unsaved.get(key)
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch (error) {
    console.warn('Could not read saved progress', error)
    return null
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    unsaved.delete(key)
  } catch (error) {
    console.warn('Could not save progress', error)
    unsaved.set(key, value)
  }
}

/** Both modes draw uniformly from the unseen practice pairs. Only their
 * numeric catalogue positions are stored, never titles or guesses. */
export function randomPair(random = Math.random) {
  const ids = PRACTICE_PAIRS.map((_, id) => id)
  const saved = read(PRACTICE_KEY)
  const seen = new Set(Array.isArray(saved) ? saved.filter(id => Number.isInteger(id) && id >= 0 && id < ids.length) : [])
  let available = ids.filter(id => !seen.has(id))
  if (!available.length) {
    const last = [...seen].at(-1)
    seen.clear()
    available = ids.filter(id => id !== last || ids.length === 1)
  }
  const next = available[Math.floor(random() * available.length)]
  write(PRACTICE_KEY, [...seen, next])
  return PRACTICE_PAIRS[next]
}

export function loadDaily(day, saved = read(GAME_KEY)) {
  return saved?.day === day && isGame(saved.game) ? saved.game : null
}

// Compare the same representation we persist. A route alone misses a timeout,
// a change of mode or a different final result with the same stops.
const sameGame = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Leave an active game intact across midnight. New and finished boards can
 * roll forward, while another tab's progress on the same day takes precedence. */
export function dailyUpdate(day, today, shown) {
  if (day !== today) return shown?.status === 'playing' ? 'finish' : 'advance'
  const latest = loadDaily(day)
  return latest && !sameGame(shown, latest) ? 'restore' : 'stay'
}

/** expected is the state seen before this move, or null on a fresh start.
 * A delayed answer or timeout must not overwrite a newer game in another tab. */
export function saveDaily(day, game, expected) {
  const stored = read(GAME_KEY)
  if (stored?.day > day) return false
  const saved = loadDaily(day, stored)
  if (saved && saved.status !== 'playing') return false
  if (expected !== undefined && !sameGame(saved, expected)) return false
  write(GAME_KEY, { day, game })
  return true
}

/** A streak is alive if the last win was today or yesterday. */
export const currentStreak = ({ streak, lastWin }, day) => (lastWin >= day - 1 ? streak : 0)

export function nextStreak({ streak, lastWin }, day) {
  if (lastWin === day) return streak
  return lastWin === day - 1 ? streak + 1 : 1
}

export function loadStats() {
  const saved = read(STATS_KEY)
  return Number.isFinite(saved?.streak) && Number.isFinite(saved?.lastWin) && Number.isFinite(saved?.best) ? saved : NO_STATS
}

export function recordWin(day, score) {
  const stats = loadStats()
  if (day < stats.lastWin) return stats
  const updated = { streak: nextStreak(stats, day), lastWin: day, best: Math.max(stats.best, score) }
  write(STATS_KEY, updated)
  write(WEEK_KEY, [...recentWins(day).filter(win => win.day !== day), { day, score }])
  return updated
}

// Keep only a week of scores on this device. No article titles or guesses.
export function recentWins(day) {
  const wins = read(WEEK_KEY)
  if (!Array.isArray(wins)) return []
  return wins.filter(win => Number.isInteger(win?.day) && win.day > day - 7 && win.day <= day &&
    Number.isFinite(win.score) && win.score >= 0 && win.score <= 100)
}

function loadPeacefulLines() {
  const saved = read(PEACE_KEY)
  return Array.isArray(saved) ? saved.filter((game) => isGame(game) && game.isPeaceful && game.status === 'playing') : []
}

const isBetween = (from, to) => (game) => game.from.title === from && game.to.title === to

/** The unfinished peaceful line between two things, if there is one. */
export const loadPeaceful = (from, to) => loadPeacefulLines().find(isBetween(from, to)) ?? null

/** Keeps the latest few unfinished lines, so a reload or the Back button never loses one. Empty ones make way. */
export function savePeaceful(game) {
  const isSamePair = isBetween(game.from.title, game.to.title)
  const others = loadPeacefulLines().filter((line) => line.stops.length > 0 && !isSamePair(line))
  write(PEACE_KEY, [...(game.status === 'playing' ? [game] : []), ...others].slice(0, MAX_PEACEFUL))
}

/**
 * Carries the line on screen on in peace mode. If this very line was carried over before, it is
 * picked up where it was left. So is any line for the pair when there is nothing on screen yet.
 */
export function keepGoing(game) {
  const waiting = loadPeaceful(game.from.title, game.to.title)
  if (waiting && (!game.stops.length || waiting.startedAs === lineOf(game))) return waiting
  const next = inPeace(game)
  savePeaceful(next)
  return next
}
