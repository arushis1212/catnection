import { isTooBroad } from './broad.js'
import { EVERYDAY_WORDS } from './everyday-words.js'

export const canNudge = (game, missed) => game.status === 'playing' &&
  (!game.sprint || !!game.isPeaceful) && (missed || game.stops.length >= 3)

const key = title => title.replace(/ \([^()]+\)$/, '').toLowerCase()
const heavy = /\b(?:war|wars|assassinat\w*|terroris\w*|died|death|murder\w*|gun|rape|sexual|suicid\w*|kill\w*|violence)\b/i

/** One fill-in-the-blank from the current article. Look only at explicit links
 * with their own name in the prose. The endpoints and used titles are only
 * exclusions. Never inspect a path to the goal or hand the answer to the form. */
export function nudge(links, excludedTitles) {
  const used = new Set(excludedTitles.map(key))
  let best = null
  let bestRank = -Infinity
  for (const [i, { target, label, before = '', after = '', cost, isPassing }] of links.entries()) {
    if (isPassing || cost > 4.5 || isTooBroad(target) || used.has(key(target))) continue
    if (!/^\p{L}{3,14}(?: \p{L}{3,12})?$/u.test(target)) continue
    const name = key(target)
    if (![name, name + 's', name + 'es'].includes(label?.toLowerCase())) continue
    const context = before + ' ' + after
    if (context.length < 26 || /[|{}<>[\]]|\(\s*[:;,]/.test(context) ||
      context.toLowerCase().includes(name) || heavy.test(context + ' ' + label)) continue
    // Favour a short, familiar noun in a sentence that fits on a phone.
    const rank = (EVERYDAY_WORDS.has(name) ? 3 : 0) + (label === label.toLowerCase() ? 2 : 0) +
      (label.length > name.length ? 1 : 0) + (context.length <= 145 ? 2 : 0) +
      (i < 5 ? 2 : 0) - name.length / 6 - (cost ?? 4)
    if (rank <= bestRank) continue
    const start = context.length > 155 && before.length > 85 ? '…' + before.slice(-85).replace(/^\S*\s/, '') : before
    const end = context.length > 155 && after.length > 70 ? after.slice(0, 70).replace(/\s\S*$/, '') + '…' : after
    const blank = label.replace(/(\p{L})(\p{L}+)/gu, (_, initial, rest) => initial + '•'.repeat([...rest].length))
    best = { title: target, clue: start + blank + end }
    bestRank = rank
  }
  return best
}
