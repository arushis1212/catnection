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

// A common word can identify the subject even when it occurs only once. Keep
// the defining phrase short so a later anecdote doesn't count as a definition.
function definingMention(article, names) {
  const present = names.filter((name) => article.fullText.includes(name))
  if (!present.length) return null
  const word = new RegExp(patternFor(present), 'u')
  const subject = escapePattern(article.title.replace(/\s*\([^()]*\)$/, ''))
  const defines = new RegExp(`^(?:the |an? )?${subject}s? (?:is|was|are|were) `, 'i')
  for (const [index, sentence] of article.sentences.entries()) {
    const match = word.exec(sentence)
    if (!match) continue
    const before = sentence.slice(0, match.index)
    const opening = defines.exec(before) ?? (index < 3 && /^(?:He|She|It|They) (?:is|was|are|were) /.exec(before))
    if (!opening) continue
    const modifiers = before.slice(opening[0].length)
      .replace(/^(?:a (?:type|kind|species|form|member) of |(?:best )?known for )/i, '')
    if (modifiers.length > 65 || /\b(?:no|not|never|in|from|with|by|of|for|at|to|who|which|that|and|but)\b/i.test(modifiers)) continue
    return quote(sentence, match)
  }
  for (const note of article.notes) {
    const label = /^(?:Colou?r|Species|Genre|Material|Occupation|Type|Industry|Medium|Ingredients?): /i.exec(note)
    if (!label) continue
    const match = word.exec(note.slice(label[0].length))
    if (match) return quote(note, { 0: match[0], index: label[0].length + match.index })
  }
  return null
}

/** Prefer direct definitions over passing uses, especially for everyday words. */
export const findMention = (article, { names, everydayNames }) =>
  findPassage(article, names, 1) ?? definingMention(article, everydayNames)
    ?? findPassage(article, everydayNames, MENTIONS_OF_EVERYDAY_WORDS)

/** For a finish, repeated uses of the actual name must occur in separate
 * sentences. Plurals and redirects can have unrelated meanings. */
export function findStrongMention(article, { title, names, everydayNames }) {
  const all = [...names, ...everydayNames]
  const definition = definingMention(article, all)
  if (definition) return definition
  const name = title.replace(/\s*\([^()]*\)$/, '')
  const forms = all.filter((form) => form.toLowerCase() === name.toLowerCase())
  if (!forms.length) return null
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}\\p{S}])(?:${forms.map(escapePattern).join('|')})(?![\\p{L}\\p{N}\\p{S}])`, 'u')
  // Repeating a different linked name (even later, without the link)
  // doesn't establish a connection to each word inside that name.
  const longerNames = new Map()
  for (const { label } of article.links) {
    if (label.length <= name.length) continue
    const part = pattern.exec(label)
    if (part) longerNames.set(label, part.index)
  }
  const phrases = [...longerNames]
  let first = null
  let count = 0
  for (const text of article.sentences) {
    const match = pattern.exec(text)
    if (!match) continue
    if (phrases.some(([label, offset]) => text.startsWith(label, match.index - offset))) continue
    first ??= quote(text, match)
    if (++count === MENTIONS_OF_EVERYDAY_WORDS) return first
  }
  return null
}
