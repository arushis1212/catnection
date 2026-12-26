import { EVERYDAY_WORDS } from './everyday-words.js'
import { isTooBroad } from './broad.js'
import { escapePattern, quote, readArticle } from './wikitext.js'

const base = (title) => title.replace(/\s*\([^()]*\)$/, '').toLowerCase()
const words = (text) => new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? [])
const contains = (name) => new RegExp(`(?<![\\p{L}\\p{N}])${escapePattern(name)}s?(?![\\p{L}\\p{N}])`, 'iu')

/** Appearance identifies a colour independently of topic overlap. A noun
 * compound such as "orange juice" gives no such evidence. */
export function colourTrait(title, before, after) {
  if (!/\(colou?r\)$/i.test(title)) return false
  return /^colou?rs?: $/i.test(before) ||
    /^[- ](?:colou?red|skinned|haired|furred|feathered|eyed|eyes?|skin|fur|hair|feathers?|plumage|scales|coat|stripes?|spots?|tabby|hue|shade)\b/i.test(after)
}

/** Let the subject's own links resolve a bare label. Only expand a partial
 * name when the full phrase identifies a specific role or named subject. */
export function contextualTarget(current, guess, expand = false) {
  const key = guess.toLowerCase()
  if (key.length < 3 || guess.includes('(')) return null
  const links = [...current.links, ...current.noteLinks]
  const matching = links.filter(l => l.label.toLowerCase() === key && base(l.target) === key)
  // A caption may repeat the name of one specific example. If the
  // player named a linked article exactly, keep that sense.
  const exact = matching.find(l => l.target.toLowerCase() === key)
  if (exact) return exact.target
  if (matching.length) return uniqueLeader(matching)
  if (!expand) return null
  const phrases = links.filter(({ label, target }) => {
    const phrase = label.toLowerCase()
    if (phrase !== base(target) || !phrase.startsWith(key + ' ')) return false
    return current.description?.toLowerCase().startsWith(phrase) ||
      (/^\p{Lu}/u.test(label) && /^\p{Lu}/u.test(label.slice(key.length + 1)) && !EVERYDAY_WORDS.has(key)
        && label.split(' ').length === 2 && !/ [IVXLCDM]+$/.test(label))
  })
  return uniqueLeader(phrases)
}

function uniqueLeader(links) {
  const counts = new Map()
  for (const { target } of links) counts.set(target, (counts.get(target) ?? 0) + 1)
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1])
  return first && first[1] > (second?.[1] ?? 0) ? first[0] : null
}

/** Evidence of a common subject beyond repeating the same word. Discount
 * large, general articles by measuring overlap relative to both sizes. */
export function topicOverlap(a, b) {
  const left = new Set(a.links.map(l => l.target))
  const right = new Set(b.links.map(l => l.target))
  let shared = 0
  for (const title of left) if (right.has(title) && !isTooBroad(title)) shared++
  return { shared, fraction: shared / Math.max(1, Math.sqrt(left.size * right.size)) }
}

/** Prefer a sense with vocabulary shared by both introductions. Count
 * distinctive terms once, irrespective of article length. */
export function contextScore(current, candidate, guess) {
  const topic = words([current.description, ...current.sentences.slice(0, 3)].join(' '))
  const definition = words([candidate.description, ...candidate.sentences.slice(0, 2)].join(' '))
  const key = base(guess)
  let score = base(candidate.title).replace(/^the /, '') === key.replace(/^the /, '') ? 2 : 0
  if (contains(current.title).test(candidate.description)) score += 2
  for (const word of definition) {
    if (word !== key && topic.has(word) && !EVERYDAY_WORDS.has(word) && !/^(?:that|this|from|with|which|also|used|have|were|their|other|such|into|most|often|known|first|between|various)$/.test(word)) score++
  }
  // An attributive adjective in a description of appearance favors a color
  // sense over a homonymous noun.
  if (/\(colou?r\)$/i.test(candidate.title)) {
    const adjective = new RegExp(`\\b${escapePattern(key)}(?:-\\w+)? [a-z]+\\b`)
    if ([...current.sentences, ...current.notes].some(t => adjective.test(t))) score += 3
  }
  return score
}

const calendar = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i
const numberedItem = /\b(?:article|act|chapter|episode|figure|number|page|part|season|section|series|version|volume|year) $/i
const notAQuantity = /^(?:and|or|but|are|was|were|has|had|that|when|which|with|from|before|after|during|until|through|the|for|out|per|million|billion|thousand|hundred)\b/i

/** A number's spelling can also be an ordinal, a date, part of a decimal
 * or a score. Keep looking for an actual count when that happens. */
export function quantity(current, page) {
  if (!/^\d{1,2}(?: \(number\))?$/.test(page.title)) return null
  const forms = [page.title.split(' ')[0], ...page.aliases.filter(t => /^[a-z]{3,}$/i.test(t) && !/^[ivxlcdm]+$/i.test(t))]
  const count = new RegExp(`\\b(?:${forms.map(escapePattern).join('|')})(?=[ -]([a-z]{3,})\\b)`, 'gi')
  for (const sentence of current.sentences.slice(0, 5)) {
    for (const match of sentence.matchAll(count)) {
      const before = sentence.slice(0, match.index)
      if (numberedItem.test(before) || /\d[.,:–—/-]\s*$/.test(before) || /\b(?:not|never) $/i.test(before)) continue
      if (calendar.test(match[1]) || notAQuantity.test(match[1])) continue
      return { article: current.title, ...quote(sentence, match), relation: 'Count' }
    }
  }
  return null
}

/** A shared source already links to both topics. Wikipedia often links
 * only the first occurrence, leaving the actual explanation unlinked. */
export function sharedExplanation(text, a, b) {
  if ([a, b].some(p => p.title.includes('(') || p.title.length < 3)) return null
  const { sentences } = readArticle(text)
  const first = contains(a.title)
  const second = contains(b.title)
  // An article defining a class can also explicitly list its members.
  for (const [category, member] of [[first, second], [second, first]]) {
    const lead = sentences[0] ?? ''
    const match = category.exec(lead)
    // A comparison or relative ("related to a whale") does not make
    // everything listed later an example of the named category.
    if (!match) continue
    const prefix = lead.slice(0, match.index).replace(/\b(?:common )?(?:type|kind|form|species|genus) of /i, '')
    if (!/\b(?:is|are) (?:an? )?(?:(?!(?:not|like|related|similar|to|for|with|than|in|of|from|called|named|and|or) )[\w-]+ ){0,4}$/i.test(prefix)) continue
    for (const sentence of sentences.slice(1)) {
      const example = member.exec(sentence)
      if (example && /\b(?:include|including|such as|examples|species|members|orders|genera)\b/i.test(sentence)) {
        return { ...quote(lead, match), related: quote(sentence, example) }
      }
    }
  }
  if ([a, b].some(p => EVERYDAY_WORDS.has(base(p.title)))) return null
  for (const sentence of sentences) {
    if (sentence.length > 360 || sentence.split(',').length > 6) continue
    const one = first.exec(sentence), two = second.exec(sentence)
    if (!one || !two) continue
    const [start, end] = one.index < two.index ? [one, two] : [two, one]
    if (end.index <= start.index + start[0].length || !/\p{L}{3}/u.test(sentence.slice(start.index + start[0].length, end.index))) continue
    if (end.index - start.index > 150 && !/\b(?:during which|because|caused|resulted|leading to)\b/i.test(sentence)) continue
    return quote(sentence, { index: start.index, 0: sentence.slice(start.index, end.index + end[0].length) })
  }
  return null
}

/** Short spoken dialogue can substantiate a recurring motif. Require
 * multiple lines and a link back to the exact work in the introduction. */
export function dialogue(text, work, other) {
  if (!text || other.title.includes('(') || EVERYDAY_WORDS.has(base(other.title))) return null
  const intro = text.split('\n==')[0].slice(0,1200)
  if (!new RegExp(`\\[\\[w:${escapePattern(work.title)}[|\\]]`, 'i').test(intro)) return null
  const name = contains(other.title)
  const lines = text.split('\n').filter(t => /^:'''[^']+''':/.test(t))
    .map(t => t.replace(/^:'''([^']+)''':/, '$1:').replace(/\[[^\]]*\]|<[^>]*>|'{2,}/g, '').trim())
    .filter(t => name.test(t.split(': ').slice(1).join(': ')))
  if (new Set(lines).size < 2) return null
  const line = lines.find(t => t.length < 140)
  return line && { article: work.title, wikiquote: true, ...quote(line, name.exec(line)) }
}
