import { whyTooBroad } from './broad.js'
import { findMention, namesOf } from './mentions.js'
import { pointsFor } from './points.js'
import { buildGraph } from './routes.js'
import { readArticle } from './wikitext.js'

const MEANINGS_TO_READ = 8

/** Reads an article once, for everything the referee will want to know about it. */
function study({ text = '', ...page }) {
  const { sentences, notes, noteLinks } = readArticle(text)
  const prose = sentences.join('\n')
  return { ...page, sentences, notes, noteLinks, fullText: `${prose}\n${notes.join('\n')}`, ...namesOf(page, prose) }
}

const sentenceLink = (a, b) => buildGraph([a, b]).neighbours.get(a.title)?.get(b.title)

function noteLink(page, other) {
  const targets = new Set([other.title, ...other.aliases])
  const found = page.noteLinks.find(({ target }) => targets.has(target))
  return found && { article: page.title, before: found.before, label: found.label, after: found.after }
}

function mention(page, other) {
  const found = findMention(page, other)
  return found && { article: page.title, ...found }
}

const findLink = (a, b) => sentenceLink(a, b) || noteLink(a, b) || noteLink(b, a)

/** What ties two articles together: a link either way, in the text or beside it, or a mention. */
const findTie = (a, b) => findLink(a, b) || mention(a, b) || mention(b, a) || null

/** Decides whether a typed stop connects to where the player is now. */
export function createReferee(wiki) {
  const opened = new Map()
  const open = async (titles) => {
    const missing = titles.filter((t) => !opened.has(t))
    const pages = missing.length ? await wiki.fetchPages(missing, { keepText: true }) : []
    for (const page of pages.map(study)) {
      for (const name of [...page.aliases, page.title]) opened.set(name, page)
    }
    return titles.map((t) => opened.get(t) ?? { ...study({ title: t, aliases: [], links: [] }), isMissing: true })
  }

  /** Of everything an ambiguous word can mean, the thing most closely tied to where the player is. */
  async function pickMeaning(game, here, meanings) {
    if (!meanings.length) return null
    const [current] = await open([here])
    const targets = new Set([...current.links, ...current.noteLinks].map(({ target }) => target))
    const likely = [...new Set([...meanings.filter((meaning) => targets.has(meaning)), ...meanings])].slice(0, MEANINGS_TO_READ)
    const onTheLine = new Set([game.from.title, ...game.stops.map((s) => s.title)])
    const candidates = (await open(likely)).filter((page) => !page.isMissing && !onTheLine.has(page.title))
    const best = candidates.find((page) => findLink(current, page)) ?? candidates.find((page) => findTie(current, page))
    return best?.title ?? null
  }

  return async function judge(game, guess) {
    const here = game.stops.at(-1)?.title ?? game.from.title
    const { title: found, isExact, meanings = [] } = await wiki.lookup(guess)
    const title = isExact ? found : await pickMeaning(game, here, meanings)
    if (!title) return { kind: 'unsure', title: found }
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
