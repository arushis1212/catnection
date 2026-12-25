import { isGame } from './game.js'

const GAME_KEY = 'catnection:daily'
const STATS_KEY = 'catnection:stats'
const NO_STATS = { streak: 0, lastWin: 0, best: 0 }

/** Private windows can block storage; the game still works, it just forgets. */
function read(key) {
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
  } catch (error) {
    console.warn('Could not save progress', error)
  }
}

export function loadDaily(day) {
  const saved = read(GAME_KEY)
  return saved?.day === day && isGame(saved.game) ? saved.game : null
}

/** Saves unless today's game already ended in another tab. Returns whether it counted. */
export function saveDaily(day, game) {
  const saved = loadDaily(day)
  const isAlreadyOver = saved !== null && saved.status !== 'playing'
  if (!isAlreadyOver) write(GAME_KEY, { day, game })
  return !isAlreadyOver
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
  return updated
}
