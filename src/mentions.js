import { EVERYDAY_WORDS, MISLEADING_WORDS } from './everyday-words.js'
import { catchAll } from './closeness.js'
import { colourTrait } from './evidence.js'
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
  const all = [...main, ...aliases.filter(alias =>
    // A verb redirect alone can be incidental ("transporting heat").
    // Keep actual article links and noun uses in the other article.
    !(isEveryday(name) && [name + 'ing', name + 'ed'].includes(alias)) &&
    !alias.endsWith(')') && !/(?:ically|ously|ively|ually|ially|icly|licly)$|^\w+ing (?:up|down|out|in|off|on|over|away|back)$/i.test(alias))]
    .filter((n) => USABLE_NAME.test(n) && !isIn(MISLEADING_WORDS, n))
  // A formal name can be capitalized while its everyday synonym is not.
  // Only uncapitalize an alias independently when the lead explicitly
  // identifies it as an alternative name.
  const introduction = ownText.split('\n', 2).join(' ')
  const introduced = n => n !== name && isEveryday(n) && introduction.includes(lowerFirst(n)) &&
    new RegExp('\\b(?:referred to as|known as|called|also termed) ' + escapePattern(lowerFirst(n)) + '\\b').test(introduction)
  const asWritten = names => names.flatMap(n => isOrdinary || introduced(n) ? [n, lowerFirst(n)] : [n])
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
    // A later template may describe a recording, award or another work.
    if (article.fields && !article.fields.has(article.original?.get(note) ?? note)) continue
    const match = word.exec(note.slice(label[0].length))
    if (match) return quote(article.original?.get(note) ?? note, { 0: match[0], index: label[0].length + match.index })
  }
  return null
}

/** A word inside another article's link is evidence for that article first.
 * Keep offsets intact so a quote can still show the original sentence. */
function independentText(article, other, finishing = false) {
  const targets = new Set([other.title, ...other.aliases])
  const names = new Set([...other.names, ...other.everydayNames].map(n => n.toLowerCase()))
  const compounds = [...names].filter(name => name.includes(' '))
  const phrases = new Set()
  const modifiers = new Set()
  const subject = article.title.replace(/\s*\([^()]*\)$/, '')
  if (subject.includes(' ') && subject.split(' ').some(w => names.has(w.toLowerCase()))) {
    phrases.add(subject)
    phrases.add(lowerFirst(subject))
  }
  // In a company biography, the company's capitalized short name does
  // not establish a connection with the common noun it is named after.
  // Preserve independent lower-case uses, including the naming story.
  const root = subject.split(' ')[0]
  const brand = subject !== root && root === other.title && [...other.names, ...other.everydayNames].includes(lowerFirst(root)) &&
    /\b(?:company|corporation|brand|business|enterprise|retailer|manufacturer)\b/i.test(article.description)
  if (brand) phrases.add(root)
  for (const { label, target, inInfobox, before } of [...article.links, ...article.noteLinks]) {
    if (targets.has(target)) continue
    if (!/\p{Lu}/u.test(label) && label.includes(' ')) {
      // An ingredient linked under a longer name may only share a word
      // with the goal. "Coffee beans" points to a different article.
      const parts = label.split(' ')
      const last = parts.at(-1)
      // "Water buffalo" names an animal. The first word alone isn't a
      // claim about water. Keep head nouns such as "racket sport", and
      // leave separate uses of the modifier available to the referee.
      if (isIn(names, parts[0]) && !names.has(last)) modifiers.add(label)
      const ingredient = inInfobox && /^(?:Materials?|Ingredients?): /i.test(before)
      const namedAfterSubject = label.startsWith(subject.toLowerCase() + ' ')
      if (finishing && (ingredient || namedAfterSubject) && target.includes(' ') &&
          (names.has(last) || names.has(last.replace(/s$/, '')))) {
        phrases.add(label)
      }
      continue
    }
    // Embedded names aren't evidence for a different article. An ordinary
    // head noun at the end ("Tsukiji fish market") still denotes its type.
    if (isIn(names, label) || label.split(/[^\p{L}\p{N}]+/u).some(w => names.has(w.toLowerCase())) ||
        (label.includes(' ') && compounds.some(name => label.toLowerCase().includes(name) &&
          !label.endsWith(' ' + name)))) phrases.add(label)
  }
  // Repeated compounds can help explain a real connection (an ocean
  // liner, wood pulp). Require independent mentions in different sentences
  // before letting the compound contribute, and don't let an incidental
  // example in the introduction supply the first mention for a finish.
  const linked = [...phrases, ...modifiers]
  for (const label of modifiers) {
    const word = new RegExp(patternFor([label.split(' ')[0]]), 'u')
    let separate = 0
    for (const line of article.sentences) {
      if (!word.test(line) || linked.some(phrase => line.includes(phrase))) continue
      if (++separate >= 2) break
    }
    const lead = article.sentences.slice(0, 3).find(line => line.includes(label))
    const defines = lead && /\b(?:is|are|was|were) (?:an? )?(?:[\p{L}-]+ ){0,4}$/u.test(lead.slice(0, lead.indexOf(label)))
    if (separate >= 2 && (!lead || defines)) continue
    phrases.add(label)
    phrases.add(label[0].toUpperCase() + label.slice(1))
  }
  if (!phrases.size) return article
  const original = new Map()
  const clean = (line) => {
    let text = line
    for (const phrase of phrases) {
      if (text.includes(phrase)) text = text.replaceAll(phrase, ' '.repeat(phrase.length))
    }
    // Even a lowercase company name may be a typo. Look for independent
    // context such as a name origin, a logo or the common noun with an article.
    if (brand && text.includes(lowerFirst(root)) && !/\b(?:logo|name|named|inspired by|depicts)\b/i.test(line)) {
      const noun = new RegExp(patternFor([lowerFirst(root)]), 'gu')
      text = text.replace(noun, (match, i) => /\b(?:a|an|the) $/i.test(line.slice(0, i)) ? match : ' '.repeat(match.length))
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
      // "X, Y and other things" names the examples, not a defining
      // relationship with the catch-all noun. Repetition can't upgrade it.
      if (finishing && !first && catchAll(before)) return null
      if (/[-“"°]$/.test(before) || /^[”"]/.test(after) || (finishing && after.startsWith('-'))) continue
      if (before && /^\p{Lu}/u.test(match[0]) && names.includes(lowerFirst(match[0]))) continue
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
    ?? proceduralMention(clean, other)
}

// Two phrases can describe the same kind of directions. Require a redirect
// AND a definition about instructions, not just a shared final noun.
function proceduralMention(source, other) {
  if (!other.aliases.some(alias => /^\w+ instructions$/i.test(alias))
      || !/\binstruction(?:s| manual| guide)\b/i.test(other.sentences[0] ?? '')) return null
  for (const sentence of source.sentences) {
    const match = /\b(?:assembly|building|installation|setup|operating|repair|maintenance|cooking|care) instructions\b/i.exec(sentence)
    if (match) return quote(source.original?.get(sentence) ?? sentence, match)
  }
  return null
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

/** A short descriptive phrase can establish a property in a lead sentence. */
function descriptionMention(article, other, finishing = false) {
  const names = other.everydayNames.map(lowerFirst).filter(n => article.fullText.includes(n))
  if (!names.length) return null
  const pattern = new RegExp(patternFor(names), 'u')
  for (const [index, line] of article.sentences.entries()) {
    const match = pattern.exec(line)
    if (!match) continue
    const before = line.slice(0, match.index)
    // "A red chair stood in the gallery" is not a trait of the gallery.
    // A standalone adjective in the lead can support a stop, but the
    // destination needs a description of the actual subject.
    const namesSubject = before.toLowerCase().includes(article.title.replace(/ \([^()]+\)$/, '').toLowerCase())
      || /^(?:He|She|It|They) (?:is|are|was|were) /.test(before)
    if (finishing && !namesSubject) continue
    const adjective = index < 3 && /(?:^|, )[Aa]n? (?:[\p{L}-]+ ){0,3}$/u.test(before)
      && /^ [a-z]+/.test(line.slice(match.index + match[0].length))
    // A second recipe in the sentence describes a component of the dish.
    const nested = finishing && (before.match(/\b(?:made|prepared|mixed|brewed) (?:with|from|of) /gi)?.length ?? 0) > 1
    const ingredient = !nested && (!finishing || before.toLowerCase().includes(article.title.toLowerCase()))
      && /\b(?:made|prepared|mixed|brewed) (?:with|from|of) (?:\w+ ){0,2}$/.test(before)
    const compound = index < 3 && /^-(?:filled|based|powered|coated|covered|shaped)\b/.test(line.slice(match.index + match[0].length))
    const colour = index < 3 && namesSubject && colourTrait(other.title, before, line.slice(match.index + match[0].length))
    if (!adjective && !ingredient && !compound && !colour) continue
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

// A single explicit relationship can be more informative than several
// mentions. Match the entire predicate between two names, never a keyword
// elsewhere in the sentence or a fact about a relative.
const BIOGRAPHY = /^(?:(?:was|were) (?:born|raised) (?:in|at)|grew up in|(?:is|was) the birthplace of) (?:the )?$/
const CREATOR = /^(?:(?:co-?)?founded|invented|created|designed|directed|wrote|composed|(?:is|was) the (?:(?:co-?)?founder|inventor|creator|designer|director|author|composer) of) (?:the )?$/
const CREATED_BY = /^(?:was|is) (?:(?:co-?)?founded|invented|created|designed|directed|written|composed) by $/

const DIRECT_FIELD = /^(?:Birth ?place|Founders?|Inventors?|Creators?|Directors?|Authors?|Composers?|Directed by|Written by): $/i

function statesRelationship(line, first, last) {
  // Allow a short description before a name but not a different subject.
  const prefix = line.slice(0, first.index)
  if (!/^(?:In \d{4}, )?(?:[Tt]he |[Aa]n? )?(?:[\p{Ll}-]+ ){0,4}$/u.test(prefix)
    || /\b(?:of|by|if|that|not|from|for|like|called|named|whether) /.test(prefix)) return false
  const between = line.slice(first.index + first.title.length, last.index)
  if (!/^,? /.test(between)) return false
  const predicate = between.replace(/^,? (?:(?:(?:is|was) (?:well |best )?known as (?:an?|the) \w+ )?(?:who|which) )?/, '')
  const birthplace = BIOGRAPHY.test(predicate)
  if (!birthplace && !CREATOR.test(predicate) && !CREATED_BY.test(predicate)) return false
  // A longer name like "Oakfield Heights" isn't evidence for "Oakfield".
  const tail = line.slice(last.index + last.title.length)
  return /^(?:$|[.,;]| (?:in|on|at|during|before|after) \d)/.test(tail)
    || (birthplace && /^ of \p{Lu}/u.test(tail))
}

function directFact(article, other) {
  // The field supplies the subject. Require the actual first link, so
  // a wider region after the birthplace can't finish the game too.
  for (const { inInfobox, target, before, label, after } of article.noteLinks) {
    if (inInfobox && target === other.title && DIRECT_FIELD.test(before)
      && (!after || after.startsWith(', '))) return { before, label, after }
  }
  // Only full, distinctive names in their original case qualify on one use.
  if (!article.names.includes(article.title) || !other.names.includes(other.title)
    || !article.fullText.includes(other.title)) return null
  for (const line of article.sentences) {
    const target = { title: other.title, index: line.indexOf(other.title) }
    if (target.index < 0) continue
    const source = { title: article.title, index: line.indexOf(article.title) }
    if (source.index < 0) continue
    const [first, last] = source.index < target.index ? [source, target] : [target, source]
    if (statesRelationship(line, first, last)) {
      return quote(article.original?.get(line) ?? line, { 0: other.title, index: target.index })
    }
  }
  return null
}

// Some important relationships are explained in a dedicated passage late
// in the article. Require both a concrete role and sustained discussion.
function sustainedRole(article, forms) {
  if (!forms.length) return null
  const name = new RegExp(patternFor(forms), 'u')
  const subject = article.title.replace(/ \([^()]+\)$/, '').split(' ').at(-1)
  const actor = new RegExp('(?:^| )' + escapePattern(subject) + "(?:'s)? ", 'u')
  let inspiration, material, uses = 0, construction = 0
  for (const line of article.sentences) {
    const match = name.exec(line)
    if (!match) continue
    const before = line.slice(0, match.index)
    if (/[-“"°]$/.test(before)) continue
    uses++
    if (/\b(?:not|never|unlike|rather than|compared to)\b/i.test(line)) continue
    const proof = () => ({ ...quote(article.original?.get(line) ?? line, match), relation: 'Sustained discussion' })
    if (actor.test(before) && /\b(?:was inspired|drew inspiration|got the idea|inspiration for)\b/i.test(before)) {
      inspiration ??= proof()
    }
    if (/\b(?:made (?:of|from)|covered with|constructed (?:of|from)|built (?:of|from)|consist(?:s|ed)? of) (?:\w+ ){0,3}$/i.test(before)
      || /^ (?:plates?|panels?|sheets?|rivets?|beams?|frames?|supports?|wires?|cables?|pipes?)\b/i.test(line.slice(match.index + match[0].length))) {
      construction++
      material ??= proof()
    }
  }
  if (inspiration && uses >= 3) return inspiration
  return uses >= 5 && construction >= 3 ? material : null
}

/** For a finish, repeated uses of the actual name must occur in separate
 * sentences. Plurals and redirects can have unrelated meanings. */
export function findStrongMention(source, other, related = false) {
  const { title, names, everydayNames } = other
  const article = independentText(source, other, true)
  const all = [...names, ...everydayNames]
  // These nouns describe almost any object or recipe. A bare plural
  // cannot identify a specific material, ingredient or component.
  if (/^(?:Material|Ingredient|Component|Object|Item|Product|Part)$/.test(title) &&
      !source.title.toLowerCase().endsWith(' ' + title.toLowerCase())) {
    return definingMention(article, [title.toLowerCase()])
  }
  const definition = definingMention(article, all) ?? descriptionMention(article, other, true)
  if (definition) return definition
  const name = title.replace(/\s*\([^()]*\)$/, '')
  const forms = all.filter((form) => form.toLowerCase() === name.toLowerCase())
  return directFact(article, other) ?? repeatedMention(article, forms, true, related)
    ?? sustainedRole(article, forms)
}
