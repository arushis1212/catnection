import { isTooBroad } from './broad.js'
import { EVERYDAY_WORDS } from './everyday-words.js'
import { MAX_STOPS, photosLeft } from './game.js'
import { prompts } from './goal-prompts.js'

export const canNudge = game => game.status === 'playing' &&
  (!game.sprint || !!game.isPeaceful) &&
  (!!game.missedHere || !!game.missedTitles?.length || game.lives === 1 || game.stops.length >= 3 || photosLeft(game) === 1)

// Only after a real struggle, offer a direction to aim for. Never suggest
// that this is a valid next move from the current photo.
export function goalPrompt(game) {
  if (!canNudge(game) || (game.lives !== 1 && game.stops.length < MAX_STOPS && photosLeft(game) !== 1)) return null
  return prompts.get(game.to.title) ?? null
}

const key = title => title.replace(/ \([^()]+\)$/, '').toLowerCase()
const heavy = /\b(?:war|wars|assassinat\w*|terroris\w*|died|death|murder\w*|guns?|bullets?|bombs?|weapons?|rape|sexual|suicid\w*|kill\w*|violence)\b/i

// A plural or a longer name can redirect straight to a used page. Without
// fetching a second article, prefer a clue whose first word is new.
const singular = name => name.replace(/(?<!s)s$/, '')

/** One fill-in-the-blank from the current article. Look only at explicit links
 * with their own name in the prose. The endpoints and used titles are only
 * exclusions. Never inspect a path to the goal or hand the answer to the form. */
export function nudge(links, excludedTitles) {
  const used = new Set(excludedTitles.map(title => singular(key(title))))
  const goal = excludedTitles.length > 1 ? key(excludedTitles.at(-1)) : ''
  // A short label such as "Venus" can point at two different pages even
  // within one article. A masked word should have one clear interpretation.
  const qualified = new Set(links.filter(link => link.target.endsWith(')') &&
    key(link.target) === link.label?.toLowerCase()).map(link => key(link.target)))
  let best = null
  let bestRank = -Infinity
  for (const [i, { target, label, before = '', after = '', cost, isPassing }] of links.entries()) {
    if (isPassing || cost > 4.5 || isTooBroad(target)) continue
    if (!/^\p{L}{3,14}(?: \p{L}{3,12})?$/u.test(target)) continue
    const name = key(target)
    if (qualified.has(name) || used.has(singular(name)) || used.has(singular(name.split(' ')[0]))) continue
    if (![name, name + 's', name + 'es'].includes(label?.toLowerCase())) continue
    const context = before + ' ' + after
    // Keep a complete sentence on screen. Cutting off either side of the
    // blank often removes the detail the player needs to solve it.
    if (context.length < 26 || context.length + label.length > 190 ||
      !/^[\p{Lu}\d]/u.test(before || label) || !/[.!?]$/.test(after) ||
      /[|{}<>[\]…]|\(\s*[:;,]/.test(context) || context.toLowerCase().includes(name) ||
      (goal && context.toLowerCase().includes(goal)) || heavy.test(context + ' ' + label)) continue
    // Favour a short, familiar noun in a sentence that fits on a phone.
    const rank = (EVERYDAY_WORDS.has(name) ? 3 : 0) + (label === label.toLowerCase() ? 2 : 0) +
      (label.length > name.length ? 1 : 0) + (context.length <= 145 ? 2 : 0) +
      (i < 5 ? 2 : 0) - name.length / 6 - (cost ?? 4)
    if (rank <= bestRank) continue
    const blank = label.replace(/(\p{L})(\p{L}+)/gu, (_, initial, rest) => initial + '•'.repeat([...rest].length))
    best = { title: target, clue: before + blank + after }
    bestRank = rank
  }
  return best
}
