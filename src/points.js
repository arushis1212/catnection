import { topicOverlap } from './evidence.js'
import { EVERYDAY_WORDS } from './everyday-words.js'
import { escapePattern } from './wikitext.js'

// Article popularity is one input. It accounts for at most 25 points.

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
const region = page => /^(?:(?:a|an|the) )?(?:[\w-]+ ){0,3}(?:subregion|region|province|territory|country|continent|archipelago) (?:in|of|comprising)\b/i.test(page.description ?? '')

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

/** Surprise and evidence are separate. A rare page by itself cannot earn
 * the high tiers, and the editorial picks play no role in scoring. */
export function scoreMove(from, next, leg, views, previous, goal, arrival) {
  const overlap = topicOverlap(from, next)
  const opening = obvious(from, next)
  const repeated = !opening && recurringTopic(from, next)
  const reverse = obvious(next, from)
  // The lead may link an ordinary concept under a synonym ("in transit").
  // Treat that as familiar even if a literal search missed the title.
  const linkedLead = leg.article === next.title && leg.cost &&
    next.sentences.slice(0, 2).includes(leg.before + leg.label + leg.after)
  // Mutual links can be asides in both directions. Don't award discovery
  // bonuses for those, or penalise an already obvious choice twice.
  const regional = region(next)
  const refinement = (leg.article === from.title || leg.article === next.title) && narrower(from, next)
  const generic = broad(next) || regional
  const passingBothWays = !opening && !repeated && !generic && leg.isMutual && leg.isPassing
  const classification = (reverse || linkedLead || passingBothWays) && ordinarySubject(next) && ordinarySubject(from)
  const familiar = refinement || leg.relation === 'Sold as' || leg.relation === 'Class rule' ||
    overlap.fraction >= 0.10 || overlap.shared >= 25 ||
    (base(from.title).length >= 3 && named(from, base(next.title))) || classification
  const direct = leg.relation && leg.relation !== 'In context'
  const detail = recurringDetail(from, next, leg)
  const concrete = leg.descriptive || leg.wikiquote || leg.related || leg.wikidata || direct ||
    leg.isMutual || reverse || (leg.cost && !leg.isPassing) || occupation(from, next, leg) || detail
  const thin = !concrete && !opening && !repeated && overlap.shared < 2
  const distinct = !generic && !opening && !repeated && !familiar
  const pivot = distinct && concrete && previous && overlap.shared > 0 && !topicOverlap(previous, next).shared
  const progress = distinct && concrete && goal && !obvious(goal, from) && (arrival || closerToGoal(from, next, goal))
  const breakdown = [['Base', 48]]
  const add = (label, value) => breakdown.push([label, value])
  add(Number.isFinite(views) ? 'Article rarity' : 'Unknown readership', Math.round(pointsFor(views) / 4))
  if (opening) add('In the opening description', -25)
  if (repeated) add('Repeated in this article', -16)
  if (familiar) add('Closely related topics', -12)
  if (generic) add(regional ? 'Broad geographic region' : 'Everyday term', regional ? -12 : -9)
  if (refinement && !opening && !repeated) add('More specific form of the same term', -16)
  if (distinct && concrete) add(detail ? 'Recurring detail in the work' : 'Specific connection', 12)
  if (progress) add(arrival ? 'Bridge to the goal' : 'Closer to the goal’s topic', 15)
  else if (pivot) add('Change of subject', 15)

  const total = breakdown.reduce((sum, [, n]) => sum + n, 0)
  const limit = thin ? 45 : !concrete ? 59 : MAX_POINTS
  const points = Math.min(limit, Math.max(MIN_POINTS, total))
  if (points !== total) add(points > total ? 'Minimum score' : 'Limited evidence', points - total)
  const reason = leg.relation === 'Count' ? 'A number in the description' :
    leg.relation === 'Fraction' ? 'A fraction in the definition' :
    opening ? 'In the opening description' : repeated ? 'Repeated in this article' :
    regional ? 'A geographic connection' : refinement ? 'A more specific term' :
    thin ? 'A mention in the text' : progress ? (arrival ? 'Bridge to the goal' : 'Closer to the goal’s topic') : pivot ? 'A change of subject' :
    familiar ? 'Close neighbours' : generic ? 'A familiar idea' : concrete ? 'A distinctive link' : 'A shared topic'
  return { points, reason, breakdown }
}
