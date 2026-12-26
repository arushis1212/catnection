import { examples } from './examples.js'
import { practice } from './practice.js'
import { addStop, arrive, createGame } from './game.js'
import { createReferee } from './referee.js'
import { connect } from './search.js'

// Treat each saved route as a sequence of guesses. Never draw a stored title
// unless today's referee accepts it with a source. Stop on an early win.
async function play(judge, about, line) {
  let game = createGame(about.get(line[0]), about.get(line.at(-1)))
  for (const title of line.slice(1)) {
    if (!about.has(title)) return null
    const result = await judge(game, title, { confirmed: true })
    if (result.kind === 'stop' && result.stop.title === title) game = addStop(game, result.stop, result.arrival)
    else if (result.kind === 'arrival' && title === game.to.title) game = arrive(game, result.arrival)
    else return null
    if (game.status === 'won') return {
      stops: [game.from.title, ...game.stops.map(s => s.title), game.to.title],
      legs: [...game.stops.map(s => s.leg), game.arrival],
    }
  }
  return null
}

async function verify(wiki, from, to, lines) {
  const judge = createReferee(wiki)
  const titles = [...new Set(lines.flat())]
  const pages = await judge.prepareAll(titles)
  const about = new Map(pages.filter(p => !p.isMissing).map(p => [p.title, { ...p.card, title: p.title }]))
  if (!about.has(from) || !about.has(to)) return null
  const distinct = new Map()
  for (const line of lines) {
    try {
      const route = await play(judge, about, line)
      if (route) distinct.set(route.stops.join('|'), route)
    } catch (error) {
      // A source required for this route might be offline. Keep other wins.
      if (error.name === 'AbortError') throw error
    }
  }
  const routes = [...distinct.values()].sort((a, b) => a.stops.length - b.stops.length)
  return routes.length ? { from, to, routes, about, opened: pages.length } : null
}

/** On a repeat request, always try the wider search instead of rechecking
 * the same guesses. Preserve the last set of answers if it comes up empty. */
export async function answersFor(wiki, from, to, { previous, played, onSearch = () => {} } = {}) {
  const unseen = result => result.routes.filter(r => r.stops.slice(1, -1).map(t => result.about.get(t).title).join('|') !== played)
  let same
  if (!previous) {
    const lines = [...examples, ...practice].filter(line => line[0] === from && line.at(-1) === to)
    if (lines.length) {
      try {
        const result = await verify(wiki, from, to, lines)
        if (result) {
          const routes = unseen(result)
          if (routes.length) return { ...result, routes }
          same = result
        }
      } catch (error) {
        if (error.name === 'AbortError') throw error
      }
    }
  }
  onSearch()
  try {
    const result = await connect(wiki, from, to)
    const routes = unseen(result)
    if (routes.length) return { ...result, routes }
    same ??= result
  } catch (error) {
    if ((!previous && !same) || error.name === 'AbortError') throw error
  }
  if (previous) return { ...previous, warning: 'I couldn’t find another route. Here’s the one you were viewing.' }
  return { ...same, warning: 'You found the only route I could verify this time.' }
}
