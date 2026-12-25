import { whyTooBroad } from './broad.js'
import { pointsFor } from './points.js'
import { buildGraph } from './routes.js'
import { findMention } from './wikitext.js'

/** The sentence tying two articles together: a link either way, or a plain mention. */
function findTie(a, b) {
  const linked = buildGraph([a, b]).neighbours.get(a.title)?.get(b.title)
  if (linked) return linked
  const mention = (page, other) => {
    const found = findMention(page.text ?? '', other.title)
    return found && { article: page.title, ...found }
  }
  return mention(a, b) || mention(b, a) || null
}

/** Decides whether a typed stop connects to where the player is now. */
export function createReferee(wiki) {
  const opened = new Map()
  const open = async (titles) => {
    const missing = titles.filter((t) => !opened.has(t))
    const pages = missing.length ? await wiki.fetchPages(missing, { keepText: true }) : []
    for (const page of pages) opened.set(page.title, page)
    return titles.map((t) => opened.get(t) ?? { title: t, aliases: [], links: [], text: '' })
  }

  return async function judge(game, guess) {
    const here = game.stops.at(-1)?.title ?? game.from.title
    const { title, isExact } = await wiki.lookup(guess)
    if (!isExact) return { kind: 'unsure', title }
    if (title === game.from.title || game.stops.some((s) => s.title === title)) return { kind: 'repeat', title }

    if (title === game.to.title) {
      const [current, end] = await open([here, title])
      const arrival = findTie(current, end)
      return arrival ? { kind: 'arrival', title, arrival } : { kind: 'miss', title, here }
    }

    const reason = whyTooBroad(title)
    if (reason) return { kind: 'refused', title, reason }
    const [[current, page, end], about] = await Promise.all([open([here, title, game.to.title]), wiki.describe([title])])
    const leg = findTie(current, page)
    if (!leg) return { kind: 'miss', title, here }
    const { image, description, views } = about.get(title)
    return { kind: 'stop', stop: { title, image, description, points: pointsFor(views), leg }, arrival: findTie(page, end) }
  }
}
