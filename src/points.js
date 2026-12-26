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

/** Estimate how surprising this choice was given the last photo. Reward a
 * change of subject when the new photo is also a verified bridge forward. */
export function scoreMove(from, next, leg, views, previous, goal, arrival) {
  const overlap = topicOverlap(from, next)
  const obviousChoice = obvious(from, next)
  const familiar = overlap.fraction >= 0.10 || overlap.shared >= 25
  const specific = !broad(next) && !obviousChoice
  const bridge = specific && (arrival && goal && !obvious(goal, from) ||
    previous && topicOverlap(previous, next).shared === 0 && overlap.shared > 0)
  const definition = obvious(next, from)
  const thin = !leg.cost && !leg.relation && !leg.descriptive && !leg.wikiquote && !leg.related &&
    !definition && !obviousChoice && overlap.shared < 2
  let points = 43 + Math.round(pointsFor(views) / 4)
  if (obviousChoice) points -= 32
  if (familiar) points -= 12
  if (broad(next)) points -= 10
  if (bridge) points += 18
  if (specific && !familiar && (leg.cost || leg.relation || leg.wikiquote || definition)) points += 10
  if (thin) points = Math.min(points, 45)
  const reason = leg.relation === 'Count' ? 'A number in the description' :
    leg.relation === 'Fraction' ? 'A fraction in the definition' :
    obviousChoice ? 'In the opening description' : thin ? 'A mention in the text' :
    bridge ? 'A change of subject' : familiar ? 'Close neighbours' :
    broad(next) ? 'A familiar idea' : 'A distinctive link'
  return { points: Math.min(100, Math.max(10, points)), reason }
}
