import { backgroundReference } from './closeness.js'
import { topicOverlap } from './evidence.js'
import { EVERYDAY_WORDS } from './everyday-words.js'
import { escapePattern } from './wikitext.js'

// Readership only breaks ties between discoveries, with at most six points.

const MAX_POINTS = 100
const MIN_POINTS = 10
const UNKNOWN_POINTS = 50
const OBSCURE_VIEWS = 50
const FAMOUS_VIEWS = 20000

const TIERS = [
  { from: 90, name: 'Cat genius', square: '🌟' },
  { from: 70, name: 'Plot twist', square: '🟪' },
  { from: 50, name: 'Curious', square: '🟦' },
  { from: 30, name: 'Paw print', square: '🟨' },
  { from: 0, name: 'Catnap', square: '⬜' },
]

export function pointsFor(dailyViews) {
  if (!Number.isFinite(dailyViews)) return UNKNOWN_POINTS
  const fame = Math.log(Math.max(1, dailyViews) / OBSCURE_VIEWS) / Math.log(FAMOUS_VIEWS / OBSCURE_VIEWS)
  const points = MAX_POINTS - fame * (MAX_POINTS - MIN_POINTS)
  return Math.round(Math.min(MAX_POINTS, Math.max(MIN_POINTS, points)))
}

export const tierFor = (points) => TIERS.find((tier) => points >= tier.from)

const base = title => title.toLowerCase().replace(/ \(.+\)$/, '')
const named = (subject, text) => new RegExp('(?<![\\p{L}\\p{N}])' + escapePattern(base(subject.title)) + 's?(?![\\p{L}\\p{N}])', 'iu').test(text)
const obvious = (a, b) => named(b, a.title + ' ' + (a.description ?? ''))
  || a.sentences.slice(0, 2).some(line => named(b, line))
const broad = page => EVERYDAY_WORDS.has(base(page.title))
// A geographic shortcut can be true and useful without being a discovery.
// Leave specific neighbourhoods, buildings and venues eligible.
const region = page => /^(?:(?:a|an|the) )?(?:[\w-]+ ){0,3}(?:subregion|region|province|territory|country|continent|archipelago|mountain range) (?:in|of|around|comprising)\b/i.test(page.description ?? '')

// A modifier on an existing common term ("outer space") adds specificity,
// but switching to it shouldn't beat a move into a new subject.
const narrower = (from, next) => {
  const term = base(from.title)
  if (term.length < 3 || !base(next.title).endsWith(' ' + term) || !ordinarySubject(from)) return false
  return ordinarySubject(next) || (next.sentences[0] ?? '').toLowerCase().includes('or simply ' + term + ',')
}

// A page for an ordinary noun may get very few visits, even if the move
// is obvious. Compare in both directions, preserving discoveries of named
// individuals, works and events within a category.
function ordinarySubject(page) {
  const title = base(page.title)
  if (broad(page)) return true
  if (/\p{Lu}/u.test(page.title.slice(1).replace(/ \(.+\)$/, ''))) return false
  if (/^(?:(?:a|an) )?(?:type|kind|style|form|species|genus|part|piece|variety) of /i.test(page.description)) return true
  // Short articles may name a subtype only once, capitalised at the start.
  const lead = page.sentences[0]?.toLowerCase() ?? ''
  if (lead.startsWith(title) && /^ is a (?:type|kind|style|form|variety) of /.test(lead.slice(title.length))) return true
  const lower = new RegExp('(?<![\\p{L}\\p{N}])' + escapePattern(title) + 's?(?![\\p{L}\\p{N}])', 'u')
  return page.sentences.slice(0, 5).some(line => lower.test(line))
}

// Wikipedia often links only the first use. Count the actual words in
// different sentences too, excluding ambiguous bare names of works.
function recurringTopic(from, next) {
  if (!next.title.endsWith(')')) {
    const word = new RegExp('(?<![\\p{L}\\p{N}])' + escapePattern(next.title) + 's?(?![\\p{L}\\p{N}])', 'iu')
    let uses = 0
    for (const line of from.sentences) if (word.test(line) && ++uses >= 4) return true
  }
  const targets = new Set([next.title, ...(next.aliases ?? [])])
  const counts = new Map()
  let hits = 0
  for (const { target } of from.links) {
    if (targets.has(target)) hits++
    counts.set(target, (counts.get(target) ?? 0) + 1)
  }
  if (hits < 3 || counts.size < 10) return false
  const peers = [...counts.values()].filter(count => count >= hits)
  return peers.length <= counts.size / 10
}

function closerToGoal(from, next, goal) {
  const after = topicOverlap(next, goal)
  if (after.shared < 4 || after.fraction < 0.02) return false
  const before = topicOverlap(from, goal)
  return after.shared > before.shared && after.fraction >= before.fraction * 2
}

// A passing mention alone is weak. A biography can also identify the
// person's occupation in its description and opening sentence, even
// when the instrument or activity is never linked as a separate page.
function occupation(from, next, leg) {
  const word = base(from.title)
  if (!/^[a-z]{4,}$/.test(word) || leg.article !== next.title ||
      leg.label?.toLowerCase() !== word || leg.isPassing || !next.description) return false
  const stem = word.replace(/(?:ing|[oe])$/, '')
  const job = new RegExp('\\b(?:' + word + '|' + stem + ')(?:ist|er|or)\\b', 'i')
  return job.test(next.description) && job.test(next.sentences[0] ?? '')
}

// A work can repeatedly feature a specific object without linking its
// article. Count separate mentions in the work, not repeats of a caption.
function recurringDetail(from, next, leg) {
  if (leg.article !== next.title || broad(from) || from.title.endsWith(')') ||
    !/\b(?:film|novel|painting|sculpture|video game|comic strip|television series)(?:$| by | based on | franchise\b| series\b)/i.test(next.description)) return false
  const word = new RegExp('(?<![\\p{L}\\p{N}])' + escapePattern(base(from.title)) + 's?(?![\\p{L}\\p{N}])', 'u')
  if (!word.test(leg.label?.toLowerCase() ?? '')) return false
  const evidence = new Set()
  for (const line of next.sentences) {
    if (word.test(line)) evidence.add(line)
    if (evidence.size >= 3) return true
  }
  return false
}

// Compare the actual citation too. A linked adjective, redirect or job
// title can define a topic without spelling out the name of its article.
function inLead(page, leg) {
  if (leg.article !== page.title || !leg.label) return false
  const text = ((leg.before ?? '') + leg.label + (leg.after ?? '')).replace(/^…|…$/g, '')
  return page.sentences.slice(0, 2).some(line => line.includes(text))
}

function definingTrait(from, leg) {
  if (!leg.article || leg.article !== from.title && leg.article !== from.character) return false
  if (/^(?:colou?rs?|species|genre|occupation|type|industry|medium): $/i.test(leg.before)) return true
  if (/^[- ](?:skinned|haired|eyed|furred|colou?red|skin|hair|fur|plumage|eyes|coat|stripes)\b/i.test(leg.after)) return true
  return leg.article === from.character && /\b(?:is|was) (?:an? )?[^.;]{0,50}$/i.test(leg.before)
}

// A player can make a surprising move with a very ordinary noun. Give
// credit when the passage explains what it actually does in this context.
function specificUse({ before = '', label = '', after = '' }) {
  const context = before.slice(-75) + label + after.slice(0, 40)
  if (/\b(?:not|never|unrelated to|unlike|rather than)\b/i.test(context)) return false
  return /\b(?:made (?:of|from)|constructed (?:of|from)|built (?:of|from)|granules of|fabricated from|detect(?:ed|ing|s)?|invented|discovered|credited with|pioneer of|adopted in|composed|depict(?:s|ed)|family that includes)\b/i.test(context) ||
    /\b(?:transmission|reception|used (?:in|to|for|as)) [^,.;]{0,42}$/i.test(before) ||
    /^ (?:is |are |were )?(?:often |commonly )?used (?:in|to|for|as) /i.test(after)
}

// A move can carry the player into a new field even if the previous
// subject occurs in the title of an artwork or the name of a device.
function namedWork(next) {
  return /\b(?:painting|novel|sculpture|play|film|book) by\b/i.test(next.description)
}

// A conspicuous example in the other direction is also an easy guess.
// In particular, don't treat a lead ingredient, product range or title
// character as a surprising connection just because the page is obscure.
function obviousExample(from, next, leg, construction) {
  if (named(from, next.description ?? '') && ordinarySubject(next)) return true
  if (/\b(?:ubiquitous|commonly associated|most often used|usually served)\b/i.test(leg.before + leg.after)) return true
  if (/\b(?:company|corporation|retailer|franchise|chain)\b/i.test(next.description) &&
      recurringTopic(next, from)) return true
  if (leg.article !== next.title) return false
  if (!construction && ordinarySubject(next) && recurringTopic(next, from) &&
      (broad(from) || /^ \(in [a-z]/i.test(leg.after))) return true
  return /\b(?:title character|protagonist)\b/i.test(leg.before)
}

function distanceBonus(overlap) {
  if (overlap.fraction >= 0.08 || overlap.shared >= 20) return 0
  if (overlap.fraction >= 0.04 || overlap.shared >= 10) return 4
  return 10
}

// A single unlinked word is weak evidence on its own. Look for the exact
// subject in prose and corroboration in the surrounding explanation.
function exactMention(source, subject, leg) {
  if (!leg || leg.article !== source.title || !leg.label || backgroundReference(leg)) return false
  const word = base(subject.title)
  const label = leg.label.toLowerCase()
  if (label !== word && label !== word + 's') return false
  // A parenthetical aside may negate a different example. Keep negations
  // around the matched word itself, including when it is inside brackets.
  const prose = part => (part ?? '').replace(/\([^()]*\)/g, '')
  const start = prose(leg.before) + label
  const end = prose(leg.after)
  const line = start + end
  // A list in a later clause ("a bear, with pictures of ...") doesn't
  // turn the subject itself into a list item. Still check the full quote
  // for negation, and keep lists such as "a bear, a fox, a hare, ...".
  const clause = start + end.split(/, (?:with|which|where|whose)\b/i, 1)[0]
  return line.length >= 25 && !/\b(?:not|never|without|unrelated|unlike|rather than)\b/i.test(line) &&
    !/^-free\b/.test(leg.after) && clause.split(', ').length < 6
}

function sharedDetails(from, next, leg) {
  const topics = new Set(from.links.map(l => l.target))
  const text = leg.before + leg.label + leg.after
  const details = new Set()
  for (const { target } of next.links) {
    if (!topics.has(target)) continue
    const term = base(target)
    if (term.length < 4 || EVERYDAY_WORDS.has(term) || term === base(from.title) || term === base(next.title)) continue
    if (named({ title: target }, text)) details.add(term)
    if (details.size >= 2) return true
  }
  return false
}

// The two endpoint articles must independently describe the same bridge.
// Common hubs, opening definitions and close neighbours are filtered by
// the caller. A recurring process can still be surprising across fields.
function independentBridge(from, next, goal, leg, arrival, overlap, repeated) {
  if (!goal || !exactMention(goal, next, arrival) || obvious(goal, from)) return false
  const across = topicOverlap(from, goal)
  if (across.fraction >= 0.02 || across.shared >= 5) return false
  const process = /ing$/.test(leg.label) &&
    /\b(?:resist|tolerate|withstand|protected from|survive|undergo) (?:the )?$/i.test(leg.before)
  if (process) return true
  return !repeated && overlap.shared >= 2 && topicOverlap(next, goal).shared >= 2
}

// Short descriptions often name a shared class directly, even when
// the articles mostly link to different examples and historical events.
function category(page) {
  const head = (page.description ?? '').toLowerCase().split(/,| (?:made|used|from|for|with|of|in|by|that|which) /, 1)[0]
  const noun = head.split(' ').at(-1)
  return /^[a-z]{4,}$/.test(noun) && !/^(?:type|kind|form|group|part|series)$/.test(noun) ? noun : null
}

function familiarMove(from, next, leg, overlap, reverse, use) {
  if (['Sold as', 'Class rule', 'Team size', 'Namesake'].includes(leg.relation)) return true
  if (leg.relation === 'Fraction') return false
  if (namedWork(next) && leg.article === next.title && !broad(from)) return false
  if (overlap.fraction >= 0.10 || overlap.shared >= 25) return true
  const ordinary = ordinarySubject(next) && ordinarySubject(from)
  const family = ordinary && category(from)
  if (family && family === category(next)) return true
  const classification = reverse && ordinary || leg.isMutual && (leg.isPassing ||
    ordinary && (overlap.fraction >= 0.05 || leg.article === from.title && leg.cost <= 1 && overlap.shared >= 2))
  const construction = /\b(?:made (?:of|from)|granules of|constructed (?:of|from))\b/i.test(leg.before)
  if (!construction && base(from.title).length >= 3 && named(from, base(next.title))) return true
  if (classification && (!use || leg.isMutual && ordinary)) return true
  return obviousExample(from, next, leg, construction)
}

// Article structure and route context supply the main signals. Never use
// the day's answer, the handpicked route or other players' private guesses.
export function scoreMove(from, next, leg, views, previous, goal, arrival) {
  const overlap = topicOverlap(from, next)
  const trait = definingTrait(from, leg)
  const opening = obvious(from, next) || inLead(from, leg) || leg.relation === 'Field'
  const repeated = !opening && !trait && recurringTopic(from, next)
  const reverse = obvious(next, from) || inLead(next, leg)
  const regional = region(next)
  const refinement = (leg.article === from.title || leg.article === next.title) && narrower(from, next)
  const generic = broad(next) || regional
  const counted = leg.relation === 'Count'
  // A proper name containing the previous word can describe a deliberate
  // design in a different field. A title match alone is insufficient.
  const design = !ordinarySubject(next) && named(from, next.title) && exactMention(next, from, leg) &&
    /\b(?:in the shape of|shaped like|modelled on|modeled on|resembling) (?:an? |the )?$/i.test(leg.before)
  const sameTitle = arrival && goal && base(next.title) === base(goal.title)
  const use = design || specificUse(leg)
  const background = backgroundReference(leg) || leg.relation === 'Namesake'
  const work = namedWork(next) && leg.article === next.title && !broad(from)
  const plotDetail = leg.article === next.title && /\b(?:video game|film|novel|comic strip|television series)\b/i.test(next.description)
    && /\b(?:players?|protagonist|collectibles?|weapons?|opponents?|characters?|plot|steal|steals)\b/i.test(leg.before + leg.after)
  const familiar = sameTitle || refinement || counted || (!design && familiarMove(from, next, leg, overlap, reverse, use))
  const direct = leg.relation && leg.relation !== 'In context'
  const detail = recurringDetail(from, next, leg)
  const compound = /^ (?:indicators?|products?|market|industry|companies)\b/i.test(leg.after) && !leg.isMutual
  const specific = !generic && !trait && !opening && !familiar && !compound && !background && exactMention(from, next, leg)
  const context = specific && !repeated && overlap.shared >= 2 && sharedDetails(from, next, leg)
  const bridge = specific && independentBridge(from, next, goal, leg, arrival, overlap, repeated)
  const concrete = !background && !compound && (leg.descriptive || leg.wikiquote || leg.related || leg.wikidata || direct ||
    use || leg.isMutual || reverse || (leg.cost && !leg.isPassing) || occupation(from, next, leg) || detail || work || plotDetail || context)
  const thin = !concrete && !opening && !trait && !repeated && overlap.shared < 2
  const distinct = concrete && !generic && !trait && !opening && !repeated && !familiar
  const progress = distinct && goal && !obvious(goal, from) && (arrival || closerToGoal(from, next, goal))
  const pivot = distinct && previous && overlap.shared > 0 && distanceBonus(overlap) > 0 &&
    !topicOverlap(previous, next).shared
  const breakdown = [['Base', 50]]
  const add = (label, value) => breakdown.push([label, value])
  if (trait) add('Defining trait', -29)
  else if (opening) add('In the opening description', -24)
  else if (repeated) add('Repeated in this article', -14)
  if (familiar) add(sameTitle ? 'Same title as the goal' : 'Closely related topics', -6)
  if (generic) add(regional ? 'Broad geographic region' : 'Everyday term', regional ? -9 : -5)
  if (refinement && !opening && !repeated) add('More specific form of the same term', -15)
  if (distinct) {
    const evidence = design ? 'A design based on the subject' : detail ? 'Recurring detail in the work' :
      plotDetail ? 'Detail from the story or game' : use ? 'A specific use' :
      context ? 'Shared details in the quote' : 'Specific connection'
    add(evidence, 12)
    const distance = distanceBonus(overlap)
    if (distance) add('Different subject matter', distance)
    const rarity = Math.round((pointsFor(views) - MIN_POINTS) / 15)
    if (rarity) add(Number.isFinite(views) ? 'Article rarity' : 'Unknown readership', rarity)
    if (progress) {
      // Named designs already give away one side of the bridge.
      const shortcut = design || named(goal, base(next.title)) || topicOverlap(from, goal).fraction >= 0.03 || plotDetail
      add(arrival ? 'Bridge to the goal' : 'Closer to the goal’s topic', shortcut ? 6 : 15)
    }
    if (pivot) add('Change of subject', 7)
  } else if (bridge) {
    add('Both articles describe this bridge', 15)
    const distance = distanceBonus(overlap)
    if (distance) add('Different subject matter', distance)
  } else if (concrete && !opening && !trait && !generic && !refinement && !counted && !sameTitle && use) {
    add('A specific use', 12)
  }
  if (familiar && !sameTitle && !refinement && !opening && !trait && !generic && !counted && concrete && goal &&
      !obvious(goal, from) && closerToGoal(from, next, goal)) {
    add('Closer to the goal’s topic', 12)
  }

  const total = breakdown.reduce((sum, [, n]) => sum + n, 0)
  const limit = background ? 25 : bridge ? MAX_POINTS : thin ? 35 : !concrete ? 45 : MAX_POINTS
  const points = Math.min(limit, Math.max(MIN_POINTS, total))
  if (points !== total) add(points > total ? 'Minimum score' : 'Limited evidence', points - total)
  const reason = counted ? 'A number in the description' :
    leg.relation === 'Fraction' ? 'A fraction in the definition' :
    sameTitle ? 'Same title as the goal' : bridge ? 'Bridge to the goal' :
    trait ? 'A defining trait' : opening ? 'In the opening description' : repeated ? 'Repeated in this article' :
    regional ? 'A geographic connection' : refinement ? 'A more specific term' :
    background ? 'Background detail' : thin ? 'A mention in the text' :
    progress ? (arrival ? 'Bridge to the goal' : 'Closer to the goal’s topic') : pivot ? 'A change of subject' :
    familiar ? 'Close neighbours' : generic ? 'A familiar idea' : use ? 'A specific use' :
    concrete ? 'A distinctive link' : 'A shared topic'
  return { points, reason, breakdown }
}
