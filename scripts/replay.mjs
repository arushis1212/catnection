// Slow, opt-in check against live sources. Use one-based route IDs for a subset.
// Audit each intended transition even when an earlier one no longer passes.
import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { createGame } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { createWiki } from '../src/wiki.js'

const routes = JSON.parse(await readFile(new URL('routes.json', import.meta.url)))
const ids = process.argv.slice(2).map(Number)
if (ids.some(id => !routes[id - 1])) throw new Error('Expected route numbers from 1 to ' + routes.length)
const wiki = createWiki({ fetchFn: async (url, options) => {
  await wait(250)
  return fetch(url, { ...options, headers: { ...options.headers,
    'User-Agent': 'CatnectionReplay/1.0 (https://github.com/arushis1212/catnection)' } })
} })
for (const [i, { start, goal, steps, expected }] of routes.entries()) {
  const route = i + 1
  if (ids.length && !ids.includes(route)) continue
  const judge = createReferee(wiki)
  const game = createGame({ title: start }, { title: goal })
  for (const [j, guess] of steps.entries()) {
    const from = game.stops.at(-1)?.title ?? start
    const target = expected[j]
    try {
      const result = await judge(game, guess)
      const proof = result.stop?.leg ?? result.arrival
      const review = 'CP'.includes(target) || (target === 'R' ? !!proof : !proof || result.stop && result.stop.title !== guess)
      console.log(JSON.stringify({ route, from, guess, target, review: !!review, result }))
    } catch (error) {
      console.log(JSON.stringify({ route, from, guess, target, error: error.message }))
      process.exitCode = 1
    }
    game.stops.push({ title: guess })
  }
}
