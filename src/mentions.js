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
function findPassage({ sentences, notes, fullText, original }, names, usesNeeded) {
  const present = names.filter((name) => fullText.includes(name))
  if (!present.length || countOf(fullText, present) < usesNeeded) return null
  // The best proof is a full sentence that uses the subject's own name, which comes first.
  const own = present.filter((name) => name.toLowerCase() === present[0].toLowerCase())
  const patterns = [own, present].map((some) => new RegExp(patternFor(some), 'u'))
  for (const passages of [sentences, notes]) {
    for (const pattern of patterns) {
      const passage = passages.find((text) => pattern.test(text))
      if (passage) return quote(original?.get(passage) ?? passage, pattern.exec(passage))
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
    return quote(article.original?.get(sentence) ?? sentence, match)
  }
  for (const note of article.notes) {
    const label = /^(?:Colou?rs?|Species|Genres?|Materials?|Occupations?|Types?|Industry|Medium|Ingredients?|Office): /i.exec(note)
    if (!label) continue
    const match = word.exec(note.slice(label[0].length))
    if (match) return quote(article.original?.get(note) ?? note, { 0: match[0], index: label[0].length + match.index })
  }
  return null
}

/** A word inside another article's link is evidence for that article first.
 * Keep offsets intact so a quote can still show the original sentence. */
function independentText(article, other) {
  const targets = new Set([other.title, ...other.aliases])
  const names = new Set([...other.names, ...other.everydayNames].map(n => n.toLowerCase()))
  const phrases = new Set()
  const subject = article.title.replace(/\s*\([^()]*\)$/, '')
  if (subject.includes(' ') && subject.split(' ').some(w => names.has(w.toLowerCase()))) {
    phrases.add(subject)
    phrases.add(lowerFirst(subject))
  }
  for (const { label, target } of [...article.links, ...article.noteLinks]) {
    if (targets.has(target)) continue
    if (!/\p{Lu}/u.test(label) && label.includes(' ')) continue
    if (label.split(/[^\p{L}\p{N}]+/u).some(w => names.has(w.toLowerCase()))) phrases.add(label)
  }
  if (!phrases.size) return article
  const original = new Map()
  const clean = (line) => {
    let text = line
    for (const phrase of phrases) {
      if (text.includes(phrase)) text = text.replaceAll(phrase, ' '.repeat(phrase.length))
    }
    if (text !== line) original.set(text, line)
    return text
  }
  const sentences = article.sentences.map(clean)
  const notes = article.notes.map(clean)
  return { ...article, sentences, notes, original, fullText: [...sentences, ...notes].join('\n') }
}

/** Common words need independent evidence. Don't count pieces of proper
 * names, quoted titles or hyphenated compounds as repeated uses. */
function repeatedMention(article, names, finishing, related = false) {
  const present = names.filter(n => article.fullText.includes(n))
  if (!present.length) return null
  const pattern = new RegExp(patternFor(present), 'gu')
  let count = 0
  let required = MENTIONS_OF_EVERYDAY_WORDS
  let first = null
  for (const [index, text] of article.sentences.entries()) {
    for (const match of text.matchAll(pattern)) {
      const before = text.slice(0, match.index)
      const after = text.slice(match.index + match[0].length)
      if (/[-“"°]$/.test(before) || /^[”"]/.test(after) || (finishing && after.startsWith('-'))) continue
      if (before && /^\p{Lu}/u.test(match[0]) && present.includes(lowerFirst(match[0]))) continue
      if (!first && finishing && index >= 3) {
        if (!related) return null
        required = 5
      }
      first ??= quote(article.original?.get(text) ?? text, match)
      if (++count >= required) return first
      if (finishing) break
    }
  }
  return null
}

export function findMention(article, other) {
  const clean = independentText(article, other)
  return definingMention(clean, other.everydayNames) ?? descriptionMention(clean, other)
    ?? categoryTrait(clean, other)
    ?? findPassage(clean, other.names, 1) ?? repeatedMention(clean, other.everydayNames, false)
    ?? qualifiedMention(clean, other)
}

// A classification can corroborate a trait but cannot supply the proof
// by itself. Show the player an actual passage describing that trait.
function categoryTrait(article, other) {
  const name = other.title.toLowerCase()
  if (!other.everydayNames.includes(name)) return null
  const property = new RegExp(`\\bwith (?:[a-z]+ ){0,2}${escapePattern(name)}\\b`, 'i')
  if (!article.categories.some(category => property.test(category))) return null
  const pattern = new RegExp(patternFor([name]), 'u')
  const line = article.sentences.find(t => t.includes(name + '-')) ?? article.sentences.find(t => pattern.test(t))
  const match = line && pattern.exec(line)
  return match && { ...quote(article.original?.get(line) ?? line, match), descriptive: true }
}

// A descriptive phrase may use a different modifier from a redirect,
// e.g. "building instructions" and "operating instructions".
function qualifiedMention(article, other) {
  for (const alias of other.aliases) {
    const [, noun] = /^[a-z]+ing ([a-z]{5,}s)$/i.exec(alias) ?? []
    if (!noun || !article.fullText.includes(noun.toLowerCase())) continue
    const pattern = new RegExp(`\\b[a-z]+ing ${noun.toLowerCase()}\\b`)
    for (const line of article.sentences) {
      const match = pattern.exec(line)
      if (match) return quote(article.original?.get(line) ?? line, match)
    }
  }
  return null
}

/** A short descriptive phrase can establish a property in a lead sentence. */
function descriptionMention(article, other, finishing = false) {
  const names = other.everydayNames.map(lowerFirst).filter(n => article.fullText.includes(n))
  if (!names.length) return null
  const pattern = new RegExp(patternFor(names), 'u')
  for (const [index, line] of article.sentences.entries()) {
    const match = pattern.exec(line)
    if (!match) continue
    const before = line.slice(0, match.index)
    const adjective = index < 3 && /(?:^|, )[Aa]n? (?:[\p{L}-]+ ){0,3}$/u.test(before)
      && /^ [a-z]+/.test(line.slice(match.index + match[0].length))
    const ingredient = (!finishing || before.toLowerCase().includes(article.title.toLowerCase()))
      && /\b(?:made|prepared|mixed|brewed) (?:with|from|of) (?:\w+ ){0,2}$/.test(before)
    const compound = index < 3 && /^-(?:filled|based|powered|coated|covered|shaped)\b/.test(line.slice(match.index + match[0].length))
    if (!adjective && !ingredient && !compound) continue
    return { ...quote(article.original?.get(line) ?? line, match), descriptive: true }
  }
  if (!finishing && /\(colou?r\)$/i.test(other.title)) {
    for (const note of article.notes) {
      const match = pattern.exec(note)
      if (match && /^ [a-z]+/.test(note.slice(match.index + match[0].length))) {
        return quote(article.original?.get(note) ?? note, match)
      }
    }
  }
  return null
}

/** For a finish, repeated uses of the actual name must occur in separate
 * sentences. Plurals and redirects can have unrelated meanings. */
export function findStrongMention(source, other, related = false) {
  const { title, names, everydayNames } = other
  const article = independentText(source, other)
  const all = [...names, ...everydayNames]
  const definition = definingMention(article, all) ?? descriptionMention(article, other, true)
  if (definition) return definition
  const name = title.replace(/\s*\([^()]*\)$/, '')
  const forms = all.filter((form) => form.toLowerCase() === name.toLowerCase())
  return repeatedMention(article, forms, true, related)
}
