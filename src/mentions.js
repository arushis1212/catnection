import { EVERYDAY_WORDS, MISLEADING_WORDS } from './everyday-words.js'
import { escapePattern, quote } from './wikitext.js'

// Whether one article talks about the subject of another, and the passage that shows it.

const MENTIONS_OF_EVERYDAY_WORDS = 3
/** Shorter names only count when they are like "AI" or "U2". */
const USABLE_NAME = /^(?:.{3,}|[\p{Lu}\p{N}]{2})$/su
const MIN_LOWER_CASE_USES = 2
const LOWER_CASE_SHARE = 0.05
/** Films, bands and brands are often named after ordinary words, and their articles use those words too. */
const LOWER_CASE_SHARE_OF_WORKS = 0.4
const NAMED_WORK = /\b(?:film|series|sitcom|drama|album|song|single|band|novels?|musical|franchise|brand|company|chain|website|magazine|newspaper|manga|anime|video game|social network\w*)\b/i

const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1)

/** Whole words only, with or without a plural ending: "wines" is not the plural of "win". */
const patternFor = (names) => `(?<![\\p{L}\\p{N}])(?:${names.map(escapePattern).join('|')})(?:s|(?<=s|x|z|ch|sh|o)es)?(?![\\p{L}\\p{N}])`
const countOf = (text, names) => text.match(new RegExp(patternFor(names), 'gu'))?.length ?? 0

function isIn(words, name) {
  const word = name.toLowerCase()
  return words.has(word) || words.has(word.replace(/s$/, ''))
}
const isEveryday = (name) => isIn(EVERYDAY_WORDS, name)

/** Its own article shows how a thing is written: "communism" is mostly in lower case there, and Barbie never is. */
function isOrdinaryWord(name, description, ownText) {
  const lower = lowerFirst(name)
  if (lower === name) return false
  const uses = countOf(ownText, [lower])
  const share = uses / (uses + countOf(ownText, [name]))
  return uses >= MIN_LOWER_CASE_USES && share >= (NAMED_WORK.test(description) ? LOWER_CASE_SHARE_OF_WORKS : LOWER_CASE_SHARE)
}

/** Every way a subject may be written elsewhere. Everyday names are kept apart, because one mention of those means little. */
export function namesOf({ title, aliases, description = '' }, ownText) {
  const name = title.replace(/\s*\([^()]*\)$/, '')
  const isOrdinary = isOrdinaryWord(name, description, ownText)
  // The bare word of "Cars (film)" usually means something else.
  const main = name === title || isOrdinary ? [name] : []
  const all = [...main, ...aliases.filter((alias) => !alias.endsWith(')'))]
    .filter((n) => USABLE_NAME.test(n) && !isIn(MISLEADING_WORDS, n))
  const asWritten = (names) => (isOrdinary ? names.flatMap((n) => [n, lowerFirst(n)]) : names)
  return { names: asWritten(all.filter((n) => !isEveryday(n))), everydayNames: asWritten(all.filter(isEveryday)) }
}

/** The passage of one article that uses any of the names, if it uses them often enough. */
function findPassage({ sentences, notes, fullText }, names, usesNeeded) {
  const present = names.filter((name) => fullText.includes(name))
  if (!present.length || countOf(fullText, present) < usesNeeded) return null
  // The best proof is a full sentence that uses the subject's own name, which comes first.
  const own = present.filter((name) => name.toLowerCase() === present[0].toLowerCase())
  const patterns = [own, present].map((some) => new RegExp(patternFor(some), 'u'))
  for (const passages of [sentences, notes]) {
    for (const pattern of patterns) {
      const passage = passages.find((text) => pattern.test(text))
      if (passage) return quote(passage, pattern.exec(passage))
    }
  }
  return null
}

/** The passage of one article that mentions another's subject, if it does so often enough to mean something. */
export const findMention = (article, { names, everydayNames }) =>
  findPassage(article, names, 1) ?? findPassage(article, everydayNames, MENTIONS_OF_EVERYDAY_WORDS)
