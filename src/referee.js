import { checkSense } from './facts.js'
import { activityProof, classRule, definingUse, depictionProof, equipmentProof, eventProof, gameplayProof,
  habitatProof, outputProof, productionProof, productProof, teamSize } from './specifics.js'
import { backgroundReference, catchAll, incidentalComparison } from './closeness.js'
import { fieldDefinition, topicalProof, clearerProof, fractionOf, incidentalTrade, roleProof, uncertainSense } from './relationships.js'
import { whyTooBroad } from './broad.js'
import { contextualTarget, contextScore, dialogue, quantity, sharedExplanation, topicOverlap } from './evidence.js'
import { findMention, findStrongMention, namesOf } from './mentions.js'
import { scoreMove } from './points.js'
import { buildGraph, canFinish } from './routes.js'
import { escapePattern, findSharedLink, normalizeTitle, readArticle } from './wikitext.js'

const MEANINGS_TO_READ = 12
const SOURCES_TO_READ = 5

/** A work and its title character can have separate articles. Only follow an
 * explicit character link with the same name, never every link in a film. */
const story = (page) => /\b(?:film|television series|animated series|cartoon|comic strip|novel|video game|sitcom|TV series)\b/i.test(page.description || page.title)
function titleCharacter(page) {
  if (page.description && !story(page)) return null
  const name = page.title.replace(/\s*\([^()]*\)$/, '')
  const title = `${name} (character)`
  return page.title !== title && page.links.some((link) => link.target === title) ? title : null
}

/** Reads an article once, for everything the referee will want to know about it. */
function study({ text = '', ...page }) {
  const { sentences, notes, noteLinks, fields } = readArticle(text)
  const prose = sentences.join('\n')
  return {
    ...page, sentences, notes, noteLinks, fields, fullText: `${prose}\n${notes.join('\n')}`,
    categories: [...text.matchAll(/^\[\[Category:([^\]|\n]+)/gmi)].map(m => m[1]),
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
  // A number's redirects include Roman numerals and ordinary words such
  // as "one". Only accept an actual count, ratio or an explicit link.
  if (/^\d{1,2}(?: \(number\))?$/.test(other.title)) return null
  // A title fragment can recur throughout an article in the wrong sense.
  // Require a link or shared subject matter to cross to a different meaning.
  const name = other.title.replace(/\s*\([^()]*\)$/, '').toLowerCase()
  const subject = page.title.replace(/\s*\([^()]*\)$/, '').toLowerCase()
  if (other.title.endsWith(')') && subject !== name && subject.split(' ').includes(name)
    && !topicOverlap(page, other).shared) return null
  const found = find(page, other)
  return found && !uncertainSense(page, other, found) ? { article: page.title, ...found } : null
}

const findLink = (a, b) => sentenceLink(a, b) || noteLink(a, b) || noteLink(b, a)
const findName = (a, b) => mention(a, b) || mention(b, a)

/** What ties two articles together: a link either way, in the text or beside it, or a mention. */
const articleTie = (a, b) => findLink(a, b) || findName(a, b)
const roleTie = (a, b) => roleProof(a, b) || roleProof(b, a)
const option = page => ({ title: page.title, description: page.description ?? '' })
const directProof = (a, b) => activityProof(a, b) || eventProof(a, b) || habitatProof(a, b) || equipmentProof(a, b) || productionProof(a, b)
const supportedAction = (a, b) => directProof(a, b) || directProof(b, a)

// Separate an explicit medium from a player's title without treating every
// multi-word miss as a request to look for other meanings.
const media = { movie: 'film', 'tv show': 'tv series', 'television series': 'tv series' }
function workQualifier(text) {
  const match = /^(.+?) (?:(\d{4}) )?(film|movie|book|novel|song|album|video game|tv show|tv series|television series)$/i.exec(text)
  if (!match || !/[\p{L}\p{N}]/u.test(match[1])) return
  const [, name, year, medium] = match
  const kind = medium.toLowerCase()
  return { name, year, kind: media[kind] ?? kind }
}

function finishTie(a, b) {
  const link = sentenceLink(a, b)
  if (canFinish(link)) return link
  const { shared, fraction } = topicOverlap(a, b)
  if (link && !catchAll(link.before) && shared >= 5 && fraction >= 0.05 && !backgroundReference(link)) return link
  if (link && backgroundReference(link) && (link.isMutual || !link.isPassing)) {
    const better = clearerProof(a, b, link)
    if (!backgroundReference(better)) return better
  }
  const related = shared >= 3 && fraction >= 0.02
  const action = supportedAction(a, b)
  if (action) return action
  const strong = (source, other) => findStrongMention(source, other, related)
  for (const [source, other] of [[a, b], [b, a]]) {
    const proof = mention(source, other, strong)
    if (!proof) continue
    // A long list can coincide with a genuine definition in the lead.
    const candidate = backgroundReference(proof) ? topicalProof(source, other, proof) : proof
    if (!backgroundReference(candidate)) return candidate
  }
  return null
}

/** An ambiguous spelling can warrant a free retry, never acceptance. */
function aliasCollision(source, other) {
  const text = source.fullText.toLowerCase()
  return other.aliases.some(alias => {
    const name = alias.toLowerCase()
    if (/^\w+ing [a-z]{5,}s$/.test(name)) {
      return new RegExp('\\b[a-z]+ing ' + name.split(' ')[1] + '\\b').test(text)
    }
    return name.length > 5 && /ly$|ing (?:up|down|in|off|out|on)$/.test(name) && text.includes(name)
  })
}

/** Decides whether a typed stop connects to where the player is now. */
export function createReferee(wiki) {
  const opened = new Map()
  const open = async (titles) => {
    const missing = [...new Set(titles.filter((t) => !opened.has(t)))]
    const pages = missing.length ? await wiki.fetchPages(missing, { keepText: true }) : []
    for (const page of pages.map(study)) {
      opened.set(page.title, page)
      for (const name of page.aliases) if (!opened.has(name)) opened.set(name, page)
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

  // Sometimes an everyday label points to a more specific article. The
  // label alone isn't enough. Its definition must explicitly link back to
  // the exact general concept, and both sources are shown to the player.
  async function subtypeTie(subject, type) {
    const word = type.title.toLowerCase()
    if (!/^[a-z]{3,}$/.test(word)) return null
    const matches = subject.links.filter(l => l.label === word && l.target.endsWith(' ' + word))
    const link = matches.find(l => !l.isPassing) ?? matches.find(l => matches.some(other =>
      other.target === l.target && l.before + l.label + l.after !== other.before + other.label + other.after))
    if (!link) return null
    const [specific] = await open([link.target])
    const definition = specific.links.find(l => l.target === type.title && l.label === word &&
      specific.sentences[0]?.includes(l.before + l.label + l.after) &&
      /\b(?:is|are) (?:an? )?(?:(?!(?:not|like|for|to|from|in|with|of) )[\w-]+ ){0,5}$/i.test(l.before))
    if (!definition) return null
    return { article: subject.title, before: link.before, label: link.label, after: link.after,
      related: { article: specific.title, before: definition.before, label: definition.label, after: definition.after } }
  }

  const checked = new Map()
  const scripts = new Map()
  const doubtful = new Set()
  const pairKey = (a, b) => [a.title, b.title].sort().join('|')

  // Use the same evidence for a typed and an automatic finish. Keep
  // expensive fallback queries off the hot path for unrelated goals.
  async function structured(a, b) {
    if (!wiki.factFor) return null
    try {
      return await wiki.factFor(a.title, b.title)
    } catch (error) {
      if (error.name === 'AbortError') throw error
      doubtful.add(pairKey(a, b))
      return null
    }
  }
  async function findTie(a, b, finishing = false) {
    if (a.isMissing || b.isMissing) throw new Error('Wikipedia couldn’t load both articles. Try again.')
    const key = [a.title, b.title].sort().concat(finishing).join('|')
    if (checked.has(key)) return checked.get(key)
    const check = finishing ? finishTie : articleTie
    let proof = fractionOf(a, b) || fieldDefinition(a, b) || fieldDefinition(b, a) || check(a, b) || await characterTie(a, b, check)
    if (!finishing && !proof?.cost && !proof?.relation && !proof?.wikiquote && !proof?.related) {
      proof = definingUse(a, b) || definingUse(b, a) || outputProof(a, b) || outputProof(b, a) || proof
    }
    if (!proof && !finishing) proof = supportedAction(a, b) || roleTie(a, b) ||
      teamSize(a, b) || teamSize(b, a) ||
      depictionProof(a, b) || depictionProof(b, a) ||
      gameplayProof(a, b) || gameplayProof(b, a) ||
      productProof(a, b) || productProof(b, a) || classRule(a, b) || classRule(b, a) ||
      await subtypeTie(a, b) || await subtypeTie(b, a) || await sharedTie(a, b)
    if (!proof && !finishing && wiki.dialogueFor) {
      for (const [work, other] of [[a, b], [b, a]]) {
        if (!story(work)) continue
        if (!scripts.has(work.title)) scripts.set(work.title, await wiki.dialogueFor(work.title))
        proof = dialogue(scripts.get(work.title), work, other)
        if (proof) break
      }
    }
    if (!proof && (!finishing || findLink(a, b))) proof = await structured(a, b)
    if (!proof && !finishing) {
      for (const [source, other] of [[a, b], [b, a]]) {
        const match = findMention(source, other)
        if (match && uncertainSense(source, other, match)) doubtful.add(pairKey(a, b))
      }
    }
    proof = topicalProof(a, b, clearerProof(a, b, proof))
    if (proof && incidentalComparison(proof)) {
      doubtful.add(pairKey(a, b))
      proof = null
    }
    if (finishing && proof && (backgroundReference(proof) || proof.relation === 'Namesake')) proof = null
    checked.set(key, proof)
    return proof
  }

  async function sharedTie(a, b) {
    const first = new Set([a.title, ...a.aliases])
    const second = new Set([b.title, ...b.aliases])
    const sources = (await wiki.sharedSources([a.title, b.title], SOURCES_TO_READ))
      .filter(({ title }) => !first.has(title) && !second.has(title) && !whyTooBroad(title))
    for (const { title, text } of sources) {
      const proof = findSharedLink(text, first, second)
      if (!proof) continue
      if (incidentalTrade(proof)) doubtful.add(pairKey(a, b))
      else return { article: title, ...proof }
    }
    for (const { title, text } of sources) {
      const proof = sharedExplanation(text, a, b)
      if (!proof) continue
      if (incidentalTrade(proof)) doubtful.add(pairKey(a, b))
      else return { article: title, ...proof }
    }
    return null
  }

  // Disambiguation pages also link examples and related topics. Before
  // ranking a connection, check that the player actually named its subject.
  function namesMeaning(current, page, guess) {
    const base = title => title.toLowerCase().replace(/^the /, '').replace(/\s*\([^()]*\)$/, '')
    const key = base(guess)
    const names = [page.title, ...page.aliases]
    if (base(page.title) === key || base(page.title) + 's' === key) return true
    const namedLink = ({ label, target }) => base(label) === key && names.includes(target)
    if (current.links.some(namedLink) || current.noteLinks.some(namedLink)) return true
    // A redirect with the same bare name as the current subject needs
    // a specific link above. It can be a second, unrelated sense.
    if (base(current.title) === key) return false
    if (page.aliases.some(name => base(name) === key)) return true
    // Some alternate names are in the definition rather than redirects.
    // Only consider a name that is also used in the source article.
    if (!/^[a-z]{3,}$/.test(key)) return false
    const word = new RegExp('\\b' + key + 's?\\b', 'i')
    if (!word.test(current.fullText)) return false
    const aka = new RegExp('\\b(?:called|known as|referred to as) (?:an? )?(?:[a-z-]+ or )?["“]?' + key + 's?\\b', 'i')
    if (page.sentences.slice(0, 8).some(line => aka.test(line))) return true
    // Some definitions introduce the full name first, then a short form.
    // Only offer that reading if the source also links to the subject.
    const short = new RegExp('\\b(?:called|known as|referred to as) [^.;]{1,60} or simply ' + key + '(?=[,.;)])', 'i')
    if (short.test(page.sentences[0] ?? '') && current.links.some(l => l.target === page.title)) return true
    // A compound phrase already checked as a synonym by the referee
    // can be the one that sent the player to this disambiguation page.
    if (page.aliases.some(alias => base(alias).endsWith(' ' + key))) {
      const evidence = mention(current, page)?.label
      if (evidence && word.test(evidence)) return true
    }
    return false
  }

  /** Favors meanings that connect to the current stop and can also reach the destination. */
  async function pickMeaning(game, here, meanings, guess, offerChoices = false) {
    if (!meanings.length) return null
    const [current, end] = await open([here, game.to.title])
    const preferred = contextualTarget(current, guess, true)
    if (preferred && !whyTooBroad(preferred)) {
      const [page] = await open([preferred])
      if (!page.isMissing && !whyTooBroad(page.title)) return page.title
    }
    const targets = new Set([...current.links, ...current.noteLinks, ...end.links, ...end.noteLinks].map(({ target }) => target))
    const likely = [...new Set([...meanings.filter((meaning) => targets.has(meaning)), ...meanings])].slice(0, MEANINGS_TO_READ)
    const onTheLine = new Set([game.from.title, ...game.stops.map((s) => s.title)])
    const candidates = (await open(likely)).filter(({ title, isMissing }) =>
      !isMissing && !onTheLine.has(title) && (title === end.title || !whyTooBroad(title)))
    const choices = (first) => [...new Set([first, ...candidates])].filter(p => p.title !== end.title)
      .slice(0, 3).map(option)
    const named = candidates.filter(page => namesMeaning(current, page, guess))
    // Several types can use the same shortened name. An article about one
    // of them linking back to us doesn't say which type the player meant.
    if (offerChoices) {
      const suffix = ' ' + guess.toLowerCase()
      const types = named.filter(p => p.title !== end.title && p.title.toLowerCase().endsWith(suffix))
      if (types.length > 1 && !named.some(p => p.title.toLowerCase() === guess.toLowerCase())) {
        const linked = types.filter(p => current.links.some(l => l.target === p.title && l.label.toLowerCase() === guess.toLowerCase()))
        if (linked.length !== 1) return { choices: types.slice(0, 3).map(option) }
        return linked[0].title
      }
    }
    const links = named.filter((page) => findLink(current, page))
    const mentions = named.filter((page) => !links.includes(page) && findName(current, page))
    const connected = links.length ? links : mentions
    const score = (page) => contextScore(current, page, guess)
      + (page.title === end.title ? Number(!!finishTie(current, end)) : 2 * Number(!!finishTie(page, end)))
    const best = connected.map(page => ({ page, score: score(page) }))
      .sort((a, b) => b.score - a.score)[0]?.page
    if (offerChoices && candidates.length > 1) {
      // A reverse reference in the body of a namesake's article is not
      // enough to choose it for the player. Keep the common meanings in
      // the list. No move or life is spent until a choice is checked.
      const weak = best && !findLink(current, best) && !mention(current, best) &&
        !finishTie(current, best) && topicOverlap(current, best).shared < 3
      const role = !best && candidates.find(p => roleTie(current, p))
      if (weak || role) {
        const options = choices(role || candidates[0]).slice(0, 2)
        if (weak && !options.some(o => o.title === best.title) && best.title !== end.title) {
          options.splice(2, 1, option(best))
        }
        if (options.length > 1) return { choices: options }
        return null
      }
    }
    if (best) return best.title
    for (const page of named) {
      if (await characterTie(current, page)) return page.title
    }
    return null
  }

  async function resolveSense(current, page, leg, end) {
    const meanings = await wiki.otherMeanings(page.title)
    const others = meanings.filter(t => t !== page.title && t !== current.title && !whyTooBroad(t))
    if (!others.length) return page
    const candidates = await open(others.slice(0, MEANINGS_TO_READ))
    // Prefer a sense which explicitly references this subject. A passing
    // use of the same spelling can't establish an unrelated meaning.
    // A longer name is plausible here if the article uses both the bare
    // word and an explicit link to the longer name (e.g. radio broadcasting).
    const expands = p => leg.label.toLowerCase() === page.title.toLowerCase() &&
      p.title.startsWith(page.title + ' ') && current.links.some(l => l.target === p.title)
    const linked = candidates.filter(p => !p.isMissing && !whyTooBroad(p.title) &&
      (namesMeaning(current, p, page.title) || expands(p)))
      .map(p => ({ page: p, link: sentenceLink(current, p) }))
      .filter(p => p.link).sort((a, b) => a.link.cost - b.link.cost)
    const exact = linked.filter(({ link }) => link.label.toLowerCase() === current.title.toLowerCase())
    if (exact.length === 1) return exact[0].page
    if (linked.length === 1 || (linked.length > 1 && linked[0].link.cost + 2 < linked[1].link.cost)) return linked[0].page
    const modifier = /ing$/i.test(leg.label) && /^ (?!(?:the|an?|those|these|to|of|in|by|during|from|with|for|at|on) )[a-z]+\b/.test(leg.after)
    const quoted = /["“]$/.test(leg.before) && /^["”]/.test(leg.after)
    const ordinary = page.everydayNames.includes(leg.label.toLowerCase())
    const lead = current.sentences.slice(0, 3).join(' ').toLowerCase()
    const subject = new RegExp(`\\b${escapePattern(current.title)}s?\\b`, 'i')
    const background = ordinary && !lead.includes(leg.label.toLowerCase()) && !subject.test(leg.before)
    if (linked.length || modifier || quoted || background) return null
    // When a bare word could decide the game, one mention is risky.
    // Two distinct descriptions of a process, each using its full name
    // as a noun, are stronger than e.g. a repeated "baking soda".
    if (finishTie(page, end)) {
      if (!/^[a-z]{3,}ing$/.test(leg.label) || leg.label !== page.title.toLowerCase()) return null
      const process = new RegExp('\\b(?:from|against|during|undergo|tolerate|withstand|prevent|resist) ' +
        leg.label + '(?=[,.;]| (?:by|during|of|in|at|from|with) )')
      if (new Set(current.sentences.filter(line => process.test(line))).size < 2) return null
    }
    return page
  }

  async function resolveGuess(game, here, guess) {
    const typed = normalizeTitle(guess)
    const known = opened.get(typed)
    const work = workQualifier(typed)
    if (known && (!work || known.title === typed)) return { title: known.title, isExact: true }
    let lookup = await wiki.lookup(guess, { work })
    if (lookup.works) {
      const choices = lookup.works.filter(page => !whyTooBroad(page.title)).slice(0, 3).map(option)
      if (!choices.length) return { ambiguous: true }
      return choices.length === 1 ? { found: choices[0].title } : { choices }
    }
    let meaning = guess
    if (!lookup.isExact && guess.includes(' ')) {
      const [current] = await open([here])
      const noun = guess.split(' ').at(-1)
      const counted = /^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) [a-z]+$/i.test(guess)
      if ((counted && current.fullText.toLowerCase().includes(guess.toLowerCase())) ||
          (!lookup.meanings && noun.length >= 6 && current.fullText.toLowerCase().includes(noun.toLowerCase()))) {
        const shorter = await wiki.lookup(noun)
        if (counted || shorter.meanings) {
          lookup = shorter
          meaning = noun
        }
      }
    }
    if (lookup.isExact) return lookup
    const title = await pickMeaning(game, here, lookup.meanings ?? [], meaning, true)
    if (title?.choices) return title
    if (!title && lookup.meanings?.length) {
      const [current] = await open([here])
      // Don't offer a homonym when the word already names this subject
      // and none of the other meanings has passed the evidence check.
      if (lookup.meanings.includes(current.title) ||
          current.title.toLowerCase().startsWith(guess.toLowerCase() + ' ')) {
        return { ambiguous: true }
      }
    }
    return { title, found: lookup.title, isExact: false }
  }

  // A word can belong to more than one field. Offer choices without
  // awarding a stop until the player confirms and the evidence is checked.
  async function choicesFor(current, page, game) {
    const key = page.title.toLowerCase()
    const candidates = [...new Set(page.links.map(l => l.target).filter(t =>
      t.toLowerCase().startsWith(key + ' (') && !t.endsWith('(disambiguation)') &&
      t !== game.to.title && t !== current.title && !whyTooBroad(t)))]
    if (!candidates.length) return []
    const others = await open(candidates.slice(0, 4))
    return [page, ...new Set(others.filter(o => !o.isMissing && o.title !== page.title &&
      (findLink(current, o) || topicOverlap(current, o).shared >= 3)))]
      .map(option)
  }

  async function judge(game, guess, { confirmed = false } = {}) {
    const here = game.stops.at(-1)?.title ?? game.from.title
    const resolved = await resolveGuess(game, here, guess)
    if (resolved.choices) return { kind: 'choose', choices: resolved.choices }
    if (resolved.ambiguous) return { kind: 'refused', title: guess, reason: 'ambiguous' }
    const { found, isExact } = resolved
    let { title } = resolved
    if (!title) return { kind: 'unsure', title: found }
    if (title === game.from.title || game.stops.some((s) => s.title === title)) return { kind: 'repeat', title }

    const isDestination = title === game.to.title
    const blocked = game.isPeaceful ? undefined : game.offLimits
    if (!isDestination && title === blocked) return { kind: 'refused', title, reason: 'shortcut' }
    const reason = isDestination ? null : whyTooBroad(title)
    if (reason) return { kind: 'refused', title, reason }
    // A reload starts with an empty cache. Read the previous photo in the
    // same batch so the scoring context is identical on a resumed line.
    const prior = game.stops.length && !isDestination ? [game.stops.at(-2)?.title ?? game.from.title] : []
    const [current, selected, end, previous] = await open([here, title, game.to.title, ...prior])
    let page = selected
    if (!isDestination && isExact && !confirmed) {
      const preferred = contextualTarget(current, guess)
      if (preferred && preferred !== title && preferred !== end.title && !whyTooBroad(preferred)) {
        const [exact] = await open([preferred])
        if (!exact.isMissing && exact.title !== end.title && !whyTooBroad(exact.title)) page = exact
      }
    }
    title = page.title
    if (title === game.from.title || game.stops.some(s => s.title === title)) return { kind: 'repeat', title }
    let leg = (!isDestination && quantity(current, page)) || await findTie(current, page, isDestination)
    if (isDestination && !leg && (topicOverlap(current, page).shared >= 3 ||
        current.links.some(l => l.label.startsWith(title + ' ')) || await findTie(current, page))) {
      return { kind: 'refused', title, reason: 'weak' }
    }
    if (!isDestination && !confirmed && isExact && title === selected.title && leg && !leg.cost &&
        !leg.relation && !leg.descriptive && !leg.wikiquote && !findLink(current, page)) {
      const choices = await choicesFor(current, page, game)
      if (choices.length > 1) return { kind: 'choose', choices }
    }
    if (leg?.article === current.title && isExact && !isDestination && /^[a-z]+$/i.test(title)
      && !findLink(current, page) && !leg.relation && !leg.descriptive && !leg.wikiquote && !leg.related && !leg.before.endsWith(': ')
      && current.links.length > 10 && page.links.length > 10 && !topicOverlap(current, page).shared) {
      const sense = await resolveSense(current, page, leg, end)
      if (!sense) return { kind: 'refused', title, reason: 'ambiguous' }
      if (sense !== page) {
        if (sense.title === end.title || sense.title === game.from.title || game.stops.some(s => s.title === sense.title)) {
          return { kind: 'unsure', title: sense.title }
        }
        page = sense
        title = page.title
        leg = articleTie(current, page)
      }
    }
    if (!leg && (doubtful.has(pairKey(current, page)) || aliasCollision(current, page) || aliasCollision(page, current))) return { kind: 'refused', title, reason: 'uncertain' }
    if (!leg && isExact && !isDestination && !title.endsWith(')') && guess.toLowerCase() === title.toLowerCase()) {
      const alternatives = (await wiki.otherMeanings(title)).filter((meaning) => meaning !== title)
      const alternative = await pickMeaning(game, here, alternatives, guess)
      if (alternative && alternative !== title) return { kind: 'unsure', title: alternative }
      const activity = alternatives.find(t => t.toLowerCase() === title.toLowerCase() + 'ing')
      if (activity && !whyTooBroad(activity) && new RegExp('\\b' + escapePattern(activity) + '\\b', 'i').test(current.fullText)) {
        return { kind: 'unsure', title: activity }
      }
    }
    if (!isDestination && title === blocked) return { kind: 'refused', title, reason: 'shortcut' }
    if (!leg && game.missedTitles?.includes(title)) return { kind: 'refused', title, reason: 'tried' }
    if (!leg) return { kind: 'miss', title, here }
    if (isDestination) return { kind: 'arrival', title, arrival: leg }

    if (!leg.cost && !leg.relation && !leg.descriptive && !leg.wikiquote && !leg.related &&
        !topicOverlap(current, page).shared && await checkSense(current, page, leg)) {
      return { kind: 'refused', title, reason: 'ambiguous' }
    }
    const arrival = await findTie(page, end, true)
    const { image, description, views } = page.card ?? (await wiki.describe([title])).get(title)
    const score = scoreMove(current, page, leg, views, previous?.isMissing ? null : previous, end, arrival)
    return { kind: 'stop', stop: { title, image, description, ...score, leg }, arrival }
  }

  // Reuse the same article for spelling help and judging. Starting a round
  // must never depend on a background request succeeding.
  judge.prepare = title => open([title]).catch(() => {})
  // The route viewer knows which articles to batch. Warming the cache
  // doesn't award any moves, each one still goes through judge().
  judge.prepareAll = open
  judge.linksFor = title => opened.get(title)?.links ?? []
  return judge
}
