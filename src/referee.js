import { whyTooBroad } from './broad.js'
import { findMention, findStrongMention, namesOf } from './mentions.js'
import { pointsFor } from './points.js'
import { buildGraph, canFinish } from './routes.js'
import { findSharedLink, normalizeTitle, readArticle } from './wikitext.js'

const MEANINGS_TO_READ = 12
const SOURCES_TO_READ = 5

/** A work and its title character can have separate articles. Only follow an
 * explicit character link with the same name, never every link in a film. */
function titleCharacter(page) {
  const name = page.title.replace(/\s*\([^()]*\)$/, '')
  const title = `${name} (character)`
  return page.title !== title && page.links.some((link) => link.target === title) ? title : null
}

/** Reads an article once, for everything the referee will want to know about it. */
function study({ text = '', ...page }) {
  const { sentences, notes, noteLinks } = readArticle(text)
  const prose = sentences.join('\n')
  return {
    ...page, sentences, notes, noteLinks, fullText: `${prose}\n${notes.join('\n')}`,
    character: titleCharacter(page), ...namesOf(page, prose),
  }
}

const sentenceLink = (a, b) => buildGraph([a, b]).neighbours.get(a.title)?.get(b.title)

function noteLink(page, other) {
  const targets = new Set([other.title, ...other.aliases])
  const found = page.noteLinks.find(({ target }) => targets.has(target))
  return found && { article: page.title, before: found.before, label: found.label, after: found.after }
}

function mention(page, other, find = findMention) {
  const found = find(page, other)
  return found && { article: page.title, ...found }
}

const findLink = (a, b) => sentenceLink(a, b) || noteLink(a, b) || noteLink(b, a)
const findName = (a, b) => mention(a, b) || mention(b, a)

/** What ties two articles together: a link either way, in the text or beside it, or a mention. */
const articleTie = (a, b) => findLink(a, b) || findName(a, b)

function finishTie(a, b) {
  const link = sentenceLink(a, b)
  if (canFinish(link)) return link
  return mention(a, b, findStrongMention) || mention(b, a, findStrongMention)
}

/** Decides whether a typed stop connects to where the player is now. */
export function createReferee(wiki) {
  const opened = new Map()
  const open = async (titles) => {
    const missing = [...new Set(titles.filter((t) => !opened.has(t)))]
    const pages = missing.length ? await wiki.fetchPages(missing, { keepText: true }) : []
    for (const page of pages.map(study)) {
      for (const name of [...page.aliases, page.title]) opened.set(name, page)
    }
    return titles.map((t) => opened.get(t) ?? { ...study({ title: t, aliases: [], links: [] }), isMissing: true })
  }

  async function characterTie(a, b, check = articleTie) {
    for (const [work, other] of [[a, b], [b, a]]) {
      if (!work.character || work.character === other.title) continue
      const [character] = await open([work.character])
      if (character.isMissing || character.title === other.title || character.title === work.title) continue
      const proof = check(character, other)
      if (proof) return proof
    }
    return null
  }

  const checked = new Map()
  async function findTie(a, b, finishing = false) {
    if (a.isMissing || b.isMissing) throw new Error('Wikipedia couldn’t load both articles. Try again.')
    const key = [a.title, b.title].sort().concat(finishing).join('|')
    if (checked.has(key)) return checked.get(key)
    const check = finishing ? finishTie : articleTie
    let proof = check(a, b) || await characterTie(a, b, check)
    if (!proof && !finishing) proof = await sharedTie(a, b)
    checked.set(key, proof)
    return proof
  }

  async function sharedTie(a, b) {
    const sources = await wiki.sharedSources([a.title, b.title], SOURCES_TO_READ)
    const first = new Set([a.title, ...a.aliases])
    const second = new Set([b.title, ...b.aliases])
    for (const { title, text } of sources) {
      if (first.has(title) || second.has(title) || whyTooBroad(title)) continue
      const proof = findSharedLink(text, first, second)
      if (proof) return { article: title, ...proof }
    }
    return null
  }

  /** Favors meanings that connect to the current stop and can also reach the destination. */
  async function pickMeaning(game, here, meanings) {
    if (!meanings.length) return null
    const [current, end] = await open([here, game.to.title])
    const targets = new Set([...current.links, ...current.noteLinks, ...end.links, ...end.noteLinks].map(({ target }) => target))
    const likely = [...new Set([...meanings.filter((meaning) => targets.has(meaning)), ...meanings])].slice(0, MEANINGS_TO_READ)
    const onTheLine = new Set([game.from.title, ...game.stops.map((s) => s.title)])
    const candidates = (await open(likely)).filter(({ title, isMissing }) =>
      !isMissing && !onTheLine.has(title) && (title === end.title || !whyTooBroad(title)))
    const links = candidates.filter((page) => findLink(current, page))
    const mentions = candidates.filter((page) => !links.includes(page) && findName(current, page))
    const connected = [...links, ...mentions]
    const best = connected.find((page) => page.title === end.title && finishTie(current, end))
      ?? connected.find((page) => page.title !== end.title && finishTie(page, end)) ?? connected[0]
    if (best) return best.title
    for (const page of candidates) {
      if (await characterTie(current, page)) return page.title
    }
    return null
  }

  return async function judge(game, guess) {
    const here = game.stops.at(-1)?.title ?? game.from.title
    const known = opened.get(normalizeTitle(guess))
    const { title: found, isExact, meanings = [] } = known ? { title: known.title, isExact: true } : await wiki.lookup(guess)
    const title = isExact ? found : await pickMeaning(game, here, meanings)
    if (!title) return { kind: 'unsure', title: found }
    if (title === game.from.title || game.stops.some((s) => s.title === title)) return { kind: 'repeat', title }

    const isDestination = title === game.to.title
    const reason = isDestination ? null : whyTooBroad(title)
    if (reason) return { kind: 'refused', title, reason }
    const [current, page, end] = await open([here, title, game.to.title])
    const leg = await findTie(current, page, isDestination)
    if (isDestination && !leg && await findTie(current, page)) return { kind: 'refused', title, reason: 'weak' }
    if (!leg && isExact && !isDestination && !title.endsWith(')') && guess.toLowerCase() === title.toLowerCase()) {
      const alternatives = (await wiki.otherMeanings(title)).filter((meaning) => meaning !== title)
      const alternative = await pickMeaning(game, here, alternatives)
      if (alternative && alternative !== title) return { kind: 'unsure', title: alternative }
    }
    if (!leg) return { kind: 'miss', title, here }
    if (isDestination) return { kind: 'arrival', title, arrival: leg }

    const arrival = await findTie(page, end, true)
    const { image, description, views } = page.card ?? (await wiki.describe([title])).get(title)
    return { kind: 'stop', stop: { title, image, description, points: pointsFor(views), leg }, arrival }
  }
}
