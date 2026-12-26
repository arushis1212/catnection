// Play complete games, with no simulated typing time. Use replay.mjs instead
// to audit every intended hop independently after a blocked move.
//
// node scripts/playtest.mjs [1 2 ...]               (one-based example IDs)
// node scripts/playtest.mjs --practice [1 2 ...]    (one-based Random route IDs)
// node scripts/playtest.mjs --plans plans.json      (JSON array of plans)
// Exact examples: ["A", "B", "C"]. Each title specifies a canonical choice.
// Custom plan: {"start":"A","goal":"C","steps":[["X",{"guess":"B","choice":"B (film)"}],"C"]}
// A nested array lists alternatives for ONE step. Stop after the first success.

import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { examples } from '../src/examples.js'
import { practice } from '../src/practice.js'
import { addMiss, addStop, arrive, createGame, scoreOf } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { createWiki } from '../src/wiki.js'

// Share only successful replies across games, never game state or failed lookups.
// Serialize requests, even if the referee asks for several batches at once.
export function playtestWiki(request = fetch, pause = wait) {
  const cache = new Map()
  let queue = Promise.resolve()
  async function load(url, options) {
    if (cache.has(url)) return cache.get(url)
    await pause(300)
    const response = await request(url, {
      ...options,
      headers: { ...options.headers, 'User-Agent': 'CatnectionPlaytest/1.0 (https://github.com/arushis1212/catnection)' },
    })
    if (!response.ok) return response
    const body = await response.json()
    const result = { ok: true, status: response.status, json: async () => body }
    if (!body.error) {
      if (cache.size >= 64) cache.delete(cache.keys().next().value)
      cache.set(url, result)
    }
    return result
  }
  return createWiki({ fetchFn(url, options) {
    const task = queue.then(() => load(url, options))
    queue = task.catch(() => {})
    return task
  } })
}

function difference(expected, route) {
  for (let index = 0; index < Math.max(expected.length, route.length); index++) {
    if (expected[index] !== route[index]) {
      return { index, expected: expected[index] ?? null, actual: route[index] ?? null }
    }
  }
}

/** A route records only stops earned by play. The goal is present only after a win. */
export async function replayGame(plan, wiki) {
  const example = Array.isArray(plan)
  const { start, goal, steps, sprint = false } = example
    ? { start: plan[0], goal: plan.at(-1), steps: plan.slice(1) }
    : plan
  const turns = []
  const judge = createReferee(wiki)
  let game = createGame({ title: start }, { title: goal })
  let finish, error, freeRetries = 0

  async function attempt(guess, confirmed = false) {
    const here = game.stops.at(-1)?.title ?? game.from.title
    const result = await judge(game, guess, { confirmed })
    turns.push({ here, guess, ...result })
    if (result.kind === 'stop') {
      game = addStop(game, result.stop, result.arrival)
      if (result.arrival) finish = 'auto'
    } else if (result.kind === 'arrival') {
      game = arrive(game, result.arrival)
      finish = 'typed'
    } else if (result.kind === 'miss') game = addMiss(game, result.title)
    else freeRetries++
    return result
  }

  try {
    const title = value => typeof value === 'string' && value.trim()
    if (!title(start) || !title(goal) || !Array.isArray(steps) || typeof sprint !== 'boolean' ||
      (example && (plan.length < 2 || !plan.every(title)))) throw new Error('Invalid game plan.')
    const from = await wiki.resolve(start)
    const to = await wiki.resolve(goal)
    if (from === to) throw new Error('The two endpoints resolve to the same article.')
    game = { ...createGame({ title: from }, { title: to }), sprint }
    for (const step of steps) {
      const before = game.stops.length
      for (const candidate of Array.isArray(step) ? step : [step]) {
        const { guess, choice } = typeof candidate === 'string'
          ? { guess: candidate, choice: example ? candidate : undefined }
          : candidate
        const result = await attempt(guess)
        if (choice && result.kind === 'choose' && result.choices.some(c => c.title === choice)) {
          await attempt(choice, true)
        } else if (choice && result.kind === 'unsure' && result.title === choice && choice !== guess) {
          // A spelling correction goes back through the input, unlike a choice button.
          await attempt(choice)
        }
        if (game.status !== 'playing' || game.stops.length !== before) break
      }
      if (game.status !== 'playing' || game.stops.length === before) break
    }
  } catch (cause) {
    error = cause.message
  }

  const status = error ? 'error' : game.status === 'playing' ? 'abandoned' : game.status
  const route = [game.from.title, ...game.stops.map(s => s.title)]
  if (status === 'won') route.push(game.to.title)
  const mismatch = example ? difference(plan, route) : undefined
  return {
    from: game.from.title, to: game.to.title, status, finish, route,
    lives: game.lives, points: scoreOf(game), freeRetries, turns, error,
    ...(example && { exact: !mismatch && status === 'won', mismatch }),
  }
}

async function main(args) {
  const custom = args[0] === '--plans'
  const random = args[0] === '--practice'
  const plans = custom ? JSON.parse(await readFile(args[1], 'utf8')) : random ? practice : examples
  if (!Array.isArray(plans) || !plans.length) throw new Error('Expected a nonempty array of games.')
  const selected = args.slice(custom ? 2 : random ? 1 : 0).map(Number)
  if (selected.some(id => !Number.isInteger(id) || !plans[id - 1])) throw new Error('Invalid one-based game ID.')
  const wiki = playtestWiki()
  const counts = { won: 0, lost: 0, abandoned: 0, error: 0, mismatches: 0 }
  for (const [i, plan] of plans.entries()) {
    if (selected.length && !selected.includes(i + 1)) continue
    const result = await replayGame(plan, wiki)
    counts[result.status]++
    if (result.exact === false) counts.mismatches++
    console.log(JSON.stringify({ id: i + 1, ...result }))
  }
  console.error(JSON.stringify(counts))
  if (counts.mismatches || counts.error) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2))
}
