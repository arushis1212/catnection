import { colourTrait, topicOverlap } from './evidence.js'
import { backgroundReference } from './closeness.js'
import { escapePattern, quote } from './wikitext.js'

const fractions = ['half', 'third', 'quarter|fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth']
const base = title => title.replace(/ \([^()]+\)$/, '').toLowerCase()
const wordInDescription = (name, text) => new RegExp('\\b' + escapePattern(name) + 's?\\b', 'i').test(text)
const passage = proof => proof.before + proof.label + proof.after

/** A denominator is part of the definition. An edition number or an
 * incidental statistic elsewhere on the page does not qualify. */
export function fractionOf(a, b) {
  const [number, item] = /^\d/.test(a.title) ? [a, b] : [b, a]
  const n = Number(/^(\d{1,2})(?: \(number\))?$/.exec(number.title)?.[1])
  const name = fractions[n - 2]
  if (!name) return null
  const pattern = new RegExp('\\b(?:(?:one|a|an)[ -](?:' + name + ')|1/' + n + ')(?= (?:of (?:a|an|the) |the )?(?:duration|length|size|value|weight|mass|volume|whole|unit|part|turn|beat|measure)\\b)', 'i')
  for (const line of item.sentences.slice(0, 2)) {
    const match = pattern.exec(line)
    if (match && !/\b(?:not|never|roughly|about|approximately)\b/i.test(line)) {
      return { article: item.title, ...quote(line, match), relation: 'Fraction' }
    }
  }
  return null
}

const sales = /\b(?:sales|sold|selling|retailers?|marketing|merchandise|stocks?|inventory|brand recognition|product lines?)\b/i
export function incidentalTrade(proof) {
  return sales.test(passage(proof)) && !/\b(?:made from|used (?:to|for)|ingredient|invented|composed of)\b/i.test(passage(proof))
}

// A field in a title can be literal or figurative. The plot needs to
// independently identify the subject, e.g. through a character's work.
function storySubject(source, name) {
  if (!/\b(?:novel|film|series|biography)\b/i.test(source.description)) return null
  const concepts = SUBJECTS.find(([field]) => field.exec(name)?.[0] === name)?.[1]
  if (!concepts) return null
  for (const line of source.sentences.slice(0, 3)) {
    const match = concepts.exec(line)
    if (match && /\b(?:story of|follows|protagonist|centres? on|centers? on|about)\b/i.test(line) &&
        !/\b(?:not|never|unlike)\b/i.test(line)) return quote(line, match)
  }
  return null
}

// Redirects help with search. An unlinked word still needs the right sense.
// A qualified title such as a kind of animal or a philosophical concept
// should not inherit every occurrence of its bare noun.
export function uncertainSense(source, other, proof) {
  if (proof.cost) return false
  // A prop at a filming accident or a detail of a set is poor evidence
  // for what a work is about. Preserve direct article links and plot text.
  if (/\b(?:film|series|sitcom|drama)\b/i.test(source.description || source.title)
      && /\b(?:on (?:the )?(?:filming|film|movie|production) set|on set during filming|during a break in filming)\b/i.test(passage(proof))
      && !topicOverlap(source, other).shared) return true
  const key = proof.label.toLowerCase()
  const name = base(other.title)
  const plain = key === name || key === name + 's' || key === name + 'es'
  // An unlinked word naming a subtype of the current topic ("... ice")
  // or used as part of a hyphenated technical noun isn't proof that it
  // refers to the standalone object. Explicit links already took priority.
  if (plain && !proof.descriptive && !proof.relation && !proof.before.endsWith(': ') &&
      (/^-(?:group|type|class|family|order|genus)\b/.test(proof.after) ||
       /\b(?:form|type|variety|kind) of [^.;]{1,60} (?:is|called) $/i.test(proof.before) &&
       proof.after.toLowerCase().startsWith(' ' + base(source.title) + ',')) &&
      topicOverlap(source, other).fraction < 0.02) return true
  // The head of a compound may stand for a different concept throughout
  // an entire article. Repeating it doesn't show the two share a subject.
  if (plain && base(source.title).endsWith(' ' + name) && source.description && other.description) {
    const related = topicOverlap(source, other)
    if (related.shared < 2 && !wordInDescription(name, source.description) && !storySubject(source, name)) return true
  }
  if (plain && (other.description || other.links.length) && other.title.endsWith(')')) {
    const qualifier = other.title.match(/\(([^()]+)\)$/)?.[1]
    const related = topicOverlap(source, other)
    if (related.shared >= 3 && related.fraction >= 0.02) return false
    if (colourTrait(other.title, proof.before, proof.after)) return false
    return !qualifier || !new RegExp('\\b' + escapePattern(qualifier) + '\\b', 'i').test(passage(proof))
  }
  if (proof.descriptive || proof.before.endsWith(': ')) return false
  // A redirected verb in a list, caption or unrelated table is a
  // particularly unreliable noun sense (e.g. a gait versus an activity).
  if (!plain && !key.includes(' ') && name.endsWith('ing') && name.startsWith(key)
    && !source.sentences.some(s => s.includes(passage(proof)))) return true
  if (key.startsWith('the ') && key !== name && name.endsWith(' ' + key.slice(4))) {
    const modifier = name.split(' ')[0]
    const about = source.sentences.slice(0, 6).join(' ') + ' ' + passage(proof)
    return !about.toLowerCase().includes(modifier) && !new RegExp('\\b' + escapePattern(key.slice(4)) + '[a-z]{2,}\\b', 'i').test(about)
  }
  return false
}

// A system and the person who practices or heads it can be discussed
// together without being synonyms. Require the actual linked role in the
// system's definition and multiple passages about it in the other article.
// Both pieces of evidence are visible, and this can never finish a round.
export function roleProof(subject, system) {
  if (!/^[a-z]{5,}(?:y|ism|ship)$/i.test(system.title) || !system.description) return null
  const root = base(system.title).replace(/(?:y|ism|ship)$/, '')
  const definition = system.sentences[0] ?? ''
  for (const { target, label, before, after } of system.links) {
    if (!/^[a-z]{5,}$/.test(label) || target.toLowerCase() !== label) continue
    if (label !== root && label !== root + 'ist') continue
    const role = new RegExp('\\b' + label + 's?\\b')
    if (!role.test(system.description) || !definition.includes(before + label + after)) continue
    const lines = subject.sentences.filter(s => role.test(s) && !/\b(?:not|never|unlike)\b/i.test(s))
    if (new Set(lines).size < 3) continue
    const name = new RegExp('\\b' + escapePattern(base(subject.title)) + 's?\\b', 'i')
    const line = lines.filter(s => name.test(s)).sort((a, b) => a.length - b.length)[0]
    if (line) return { article: subject.title, ...quote(line, role.exec(line)), relation: 'Role',
      related: { article: system.title, before, label, after } }
  }
  return null
}

const ROLE = /\b(?:known for|named (?:for|after)|born in|invented|played (?:the |a )?role|used (?:in|to|for|as)|responsible for|designed (?:for|to)|speciali[sz]es in|developed|based on|founded|discovered|composed|depicts|located in|consists of|made (?:of|from))\b/i

// A source may give its common name explicitly, or introduce itself and
// then refer to itself as "The [category]". Both are clearer than an aside.
// This only changes which text is shown for an already verified move.
function openingProof(source, other, proof) {
  const [lead, second] = source.sentences
  const name = base(other.title)
  if (!lead || other.title.endsWith(')') || !/^[a-z]{3,}(?: [a-z]+)?$/.test(name)) return null
  const prefix = base(source.title)
  if (!lead.toLowerCase().startsWith(prefix + ' ') && !lead.toLowerCase().startsWith(prefix + ',')) return null
  const alias = new RegExp('^' + escapePattern(prefix) + ', (?:or simply|also known as|also called) (' + name + '),', 'i').exec(lead)
  if (alias && prefix.endsWith(' ' + name)) {
    return { ...proof, article: source.title, ...quote(lead, { 0: alias[1], index: alias[0].length - name.length - 1 }) }
  }
  if (second?.startsWith('The ' + name + ' ') && lead.length + second.length <= 300 &&
      wordInDescription(name, lead) && /\b(?:is|was) (?:an? |the )/.test(lead) &&
      /^(?:is|was|has|became) /.test(second.slice(name.length + 5))) {
    return { ...proof, article: source.title, before: lead + ' The ', label: name, after: second.slice(name.length + 4) }
  }
  return null
}

// Prefer "the ... is a small wild cat" to a capitalized word in the
// name of an organization. Require a direct definition of this subject.
function categoryInLead(source, other, proof) {
  const name = base(other.title)
  if (other.title.endsWith(')') || !/^[a-z]{3,}$/.test(name) ||
      proof.label !== other.title || !/^ \p{Lu}/u.test(proof.after)) return null
  const lead = source.sentences[0] ?? ''
  const subject = escapePattern(base(source.title))
  const start = new RegExp('^(?:the |an? )?' + subject + '(?: \\([^()]*\\))? (?:is|was) an? ', 'i').exec(lead)
  if (!start) return null
  const match = new RegExp('\\b' + name + '\\b').exec(lead.slice(start[0].length))
  if (!match || match.index > 45 || /\b(?:not|with|of|unlike|for|from)\b/.test(match.input.slice(0, match.index))) return null
  return { ...proof, ...quote(lead, { 0: match[0], index: start[0].length + match.index }) }
}

// A real connection can have a misleading first quotation. For example,
// a page about weather can mention power plants before it discusses crops.
// Keep the original proof's strength and require independent wording.
function independentExample(source, other, proof) {
  const name = base(other.title)
  if (other.title.endsWith(')') || !/^[a-z]{3,}(?: [a-z]+)?$/.test(name)) return null
  const incidental = /\b(?:index of|who (?:likes?|enjoys?)) [^.;]{0,45}$/i.test(proof.before)
  const compound = !proof.cost && source.links.some(l => l.target !== other.title &&
    l.label.endsWith(' ' + proof.label) && (proof.before + proof.label).endsWith(l.label))
  if (!incidental && !compound && !/^-free\b/.test(proof.after)) return null
  const term = new RegExp('(?<![\\p{L}-])' + name + 's?(?![\\p{L}-])', 'u')
  for (const line of source.sentences) {
    const match = term.exec(line)
    if (!match || line.length > 250 || line.includes(passage(proof)) ||
        /\b(?:not|never|without|index of|who likes?)\b/i.test(line)) continue
    const describes = wordInDescription(base(source.title), line)
    const material = /^-free\b/.test(proof.after) && /\b(?:made|make) [\w -]{1,35} from $/i.test(line.slice(0, match.index))
    if (!describes && !material) continue
    if (source.links.some(l => l.target !== other.title && l.label.includes(match[0]) && line.includes(l.label))) continue
    const excerpt = quote(line, match)
    if (!backgroundReference(excerpt)) return { ...proof, ...excerpt }
  }
  return null
}

/** Rerank only passages about an already verified subject. Never promote
 * the strength of a link or change what it points at to improve the quote. */
export function clearerProof(a, b, proof) {
  if (!proof || proof.wikiquote || proof.related || proof.relation || proof.descriptive) return proof
  const source = proof.article === a.title ? a : proof.article === b.title ? b : null
  if (!source || !proof.label || !source.sentences.length) return proof
  const other = source === a ? b : a
  const label = proof.label
  const main = base(other.title)
  // A compound can be named after something it explicitly does not
  // contain. Show the naming explanation and never call it an ingredient.
  if (base(source.title).endsWith(' ' + main) && /^[a-z]{3,}$/.test(main)) {
    const denial = new RegExp('\\bcontains? no (?:[a-z]+ ){0,2}' + main + '\\b', 'i')
    const term = new RegExp('\\bterm (' + main + ') refers (?:only )?to\\b', 'i')
    for (const line of source.sentences) {
      const match = term.exec(line)
      if (match && denial.test(line)) return { ...proof, relation: 'Namesake',
        ...quote(line, { 0: match[1], index: match.index + 5 }) }
    }
  }
  const original = passage(proof)
  const shortened = original.includes('…')
  const originalLead = source.sentences.slice(0, 3).includes(original)
  // With a link each way, a sentence about both subjects is more useful
  // than a detail about a third party. Keep the exact target or its alias.
  if (proof.isMutual && !originalLead && !wordInDescription(base(source.title), original)) {
    const phrase = new RegExp('\\b' + escapePattern(main) + 's? (?:[a-z-]+ ){0,2}' +
      escapePattern(base(source.title)) + 's?\\b', 'i')
    const names = [source.title, ...source.aliases]
    const reverse = other.links.find(link => names.includes(link.target) && !backgroundReference(link) &&
      phrase.test(passage(link)))
    if (reverse) return { ...proof, article: other.title, before: reverse.before, label: reverse.label, after: reverse.after }
    const noun = base(source.title)
    if (/^[a-z]{4,}$/.test(noun) && source.names.concat(source.everydayNames).includes(noun)) {
      const line = other.sentences.find(s => phrase.test(s) && !/\b(?:no|not|never|unlike)\b/i.test(s))
      const match = line && new RegExp('\\b' + noun + 's?\\b').exec(line)
      if (match) return { ...proof, article: other.title, ...quote(line, match) }
    }
  }
  if (!proof.cost && base(source.title).endsWith(' ' + main)) {
    const story = storySubject(source, main)
    if (story) return { ...proof, ...story, relation: 'In context' }
  }
  const opening = categoryInLead(source, other, proof) || openingProof(source, other, proof) || openingProof(other, source, proof)
  if (opening) return opening
  const example = independentExample(source, other, proof)
  if (example) return example
  if (!proof.cost && label.toLowerCase() === main && !other.title.endsWith(')')) {
    const term = new RegExp('\\b' + escapePattern(main) + 's?\\b')
    const subject = new RegExp('^(?:The )?' + escapePattern(base(source.title)) + ' (?:is|was|has been|can be) (?:studied|measured|used|examined|defined|classified) ', 'i')
    const line = source.sentences.find(s => subject.test(s) && term.test(s))
    if (line) return { ...proof, ...quote(line, term.exec(line)) }
  }
  // When a common word is only part of a longer linked name, prefer
  // an independent explanation of what the subject does with it.
  if (!proof.cost && label === main && source.links.some(link => link.label.startsWith(main + ' '))) {
    const term = new RegExp('\\b' + escapePattern(main) + '\\b(?!-free\\b)')
    for (const line of source.sentences) {
      const match = term.exec(line)
      if (match && wordInDescription(base(source.title), line) &&
          /\b(?:used (?:in|for|to)|ability to|known for|essential (?:for|to)|requires?|depends? on)\b/.test(line) &&
          !/\b(?:not|never)\b/.test(line) && !source.links.some(l => l.label.startsWith(main + ' ') && line.includes(l.label))) {
        return { ...proof, ...quote(line, match) }
      }
    }
  }
  // A descriptive link label can conceal the obvious noun in the very
  // same sentence. Preserve the link's strength and show the noun.
  if (proof.cost && proof.isPassing && !other.title.endsWith(')') && !shortened &&
      label.toLowerCase() !== main && other.names.concat(other.everydayNames).includes(main)) {
    const match = new RegExp('\\b' + escapePattern(main) + 's?\\b').exec(original)
    if (match) return { ...proof, ...quote(original, match) }
  }
  // Keep a lower-case word from the naming story instead of replacing
  // it with a shorter opening sentence about the eponymous company.
  if (label === main && source.title.startsWith(other.title + ' ') && /\b(?:logo|name|flag)\b/i.test(original)) return proof
  const background = backgroundReference(proof)
  const weak = background || !proof.before && !proof.after || /\(see $/i.test(proof.before) ||
    /^See also: /.test(proof.before) || /\b(?:transitions between|sound of|campaign|tour in)\b/i.test(original)
  if (proof.isPassing && !source.title.endsWith(')') && base(source.title) !== main) {
    const lead = other.sentences[0] ?? ''
    const name = new RegExp('(?<![\\p{L}\\p{N}])' + escapePattern(base(source.title)) + 's?(?![\\p{L}\\p{N}])', 'u')
    const match = name.exec(lead)
    if (match && name.test(other.description ?? '') && /\b(?:is|are) (?:an? )?[^.;]{0,50}$/.test(lead.slice(0, match.index))
        && !/\b(?:not|unlike|similar|compared)\b/.test(lead)) {
      return { ...proof, article: other.title, ...quote(lead, match) }
    }
  }
  // A list item or incidental reference may have a fuller explanation
  // in the other direction. Require the exact name and a matching link.
  if (weak && !source.title.endsWith(')') && base(source.title) !== main) {
    const pattern = new RegExp('(?<![\\p{L}\\p{N}])' + escapePattern(source.title) + '(?![\\p{L}\\p{N}])', 'iu')
    const mentions = other.sentences.filter(line => pattern.test(line))
    for (const line of mentions) {
      const match = pattern.exec(line)
      const linked = other.links.some(link => link.target === source.title && link.label === match[0])
      const phrase = line.toLowerCase().includes(main + ' ' + base(source.title))
      if (!linked && !(phrase && !proof.before && !proof.after && match[0] === base(source.title))) continue
      if (!ROLE.test(line) && !line.toLowerCase().includes(main) && !/\b(?:born|founded|opened)\b/i.test(line)) continue
      return { ...proof, article: other.title, ...quote(line, match) }
    }
  }
  if (base(a.title) === base(b.title) || main !== label.toLowerCase()) return proof
  if (source.links.some(l => l.label === label && l.target !== other.title && !other.aliases.includes(l.target))) return proof
  if (originalLead && !weak && !shortened) return proof
  const labels = [label]
  if (main.length > 3 && !other.title.endsWith(')') && !label.endsWith('s')) labels.push(label + 's')
  if (main.length > 3 && !other.title.endsWith(')')) {
    labels.push('under' + main)
  }
  const pattern = new RegExp('(?<![\\p{L}\\p{N}])(?:' + labels.map(escapePattern).join('|') + ')(?![\\p{L}\\p{N}])', 'u')
  let score = weak ? 0 : 5
  let best = proof
  for (const [i, line] of source.sentences.entries()) {
    if (!line.includes(label) || line === original || line.length > 310) continue
    const match = pattern.exec(line)
    if (!match || /^-free\b/.test(line.slice(match.index + match[0].length)) || backgroundReference(quote(line, match))) continue
    const purpose = /\b(?:(?:capital|home|member|part|material) (?:of|for)|discoveries in)\b/i.test(line)
    if (background && !ROLE.test(line) && !purpose) continue
    if (sales.test(line) || /\b(?:award|medal|honou?r|prize)\b/i.test(line)) continue
    const phrase = line.toLowerCase().includes(main + ' ' + base(source.title))
    const rank = (i < 3 ? 4 : 0) + (ROLE.test(line) || purpose ? 4 : 0) +
      (phrase ? 5 : line.toLowerCase().includes(base(source.title)) ? 2 : 0)
      + (line.length < 170 ? 1 : 0)
    if (rank > score) {
      score = rank
      best = { ...proof, ...quote(line, match) }
    }
  }
  return best
}
// Only used to choose a more informative quote AFTER a connection passes.
// Every explanation is a visible sentence from one of the two articles.
const SUBJECTS = [
  [/\banimation\b/i, /\banimated (?:television |comedy |TV )*(?:series|film|sitcom|show|short)\b/i],
  [/\bmathematics\b/i, /\b(?:mathematician|algebra|calculus|geometry|number theory)\b/i],
  [/\bastronomy\b/i, /\b(?:astronomer|observatory|telescopes?|celestial objects)\b/i],
  [/\bbiology\b/i, /\b(?:biologist|evolutionary biology|living organisms|cellular processes)\b/i],
  [/\bpainting\b/i, /\b(?:painter|painted|paintings)\b/i],
  [/\barchitecture\b/i, /\b(?:architect|architectural style|building design)\b/i],
  [/\bwriting\b/i, /\b(?:author|novelist|writer|screenwriter)\b/i],
  [/\bfilm\b/i, /\b(?:filmmaker|film director|cinematographer)\b/i],
  [/\bmusic\b/i, /\b(?:musician|composer|songwriter|recording artist)\b/i],
  [/\bphotography\b/i, /\b(?:photographer|photographic process)\b/i],
  [/\bagriculture\b/i, /\b(?:agricultural production|cultivation of crops|farming)\b/i],
  [/\bphysics\b/i, /\b(?:physicists?|fluid dynamics|fluid mechanics|thermodynamics|intermolecular|surface tension|gravitational forces?)\b/i],
  [/\bchemistry\b/i, /\b(?:chemical reactions?|chemist|caramelization|oxidation|fermentation|polymeri[sz]ation|Maillard reaction)\b/i],
  [/\bmedicine\b/i, /\b(?:medicinal|pharmaceuticals?|drug discovery|for medicine)\b/i],
  [/\bgovernment\b/i, /\b(?:federal agency|agency of the|executive branch|head of state|head of government)\b/i],
  [/\bnatural environment\b/i, /\b(?:natural ecosystems?|environmental (?:damage|concerns|impact|pollution))\b/i],
  [/\btelevision show\b/i, /\b(?:television (?:series|programme|program|show)|miniseries)\b/i],
  [/\bshoe\b/i, /\b(?:footwear|shoemaker|shoes|clogs)\b/i],
  [/\bsound\b/i, /\b(?:vocals|vocal range|singing voice|vocal style|sound waves)\b/i],
  [/\bentertainment\b/i, /\b(?:performing arts|performances? (?:for|in front of) (?:an |the )?audience)\b/i],
  [/\bfood\b/i, /\b(?:food safety|food supply|food preparation)\b/i],
]

const originalDefinition = (article, proof) => proof.before.endsWith(': ') ||
  article.sentences.slice(0, 3).includes(passage(proof))

export function topicalProof(a, b, proof) {
  if (!proof || proof.related || proof.wikiquote || proof.relation || proof.descriptive) return proof
  const article = proof.article === a.title ? a : proof.article === b.title ? b : null
  if (!article) return proof
  const other = article === a ? b : a
  // Prefer a role in the definition or a concrete example in the article
  // being discussed. Don't replace an explicit statement with a passing use.
  if (originalDefinition(article, proof) || proof.cost && !proof.isPassing &&
    proof.before.length < 100 && !proof.before.startsWith('…')) return proof
  for (const [subject, concepts] of SUBJECTS) {
    for (const [topic, page] of [[a, b], [b, a]]) {
      if (subject.exec(topic.title)?.[0].toLowerCase() !== topic.title.toLowerCase()) continue
      for (const [i, line] of page.sentences.entries()) {
        const match = concepts.exec(line)
        if (!match || /\b(?:not|never|unlike)\b/.test(line)) continue
        if (i >= 2 && (line.length > 220 || /^\p{Lu}/u.test(match[0]) || proof.cost)) continue
        if (i >= 2 && page !== article && !/\b(?:mechanics|dynamics|intermolecular|reaction|ecosystems?|branch|safety)\b/i.test(line)) continue
        return { ...proof, article: page.title, ...quote(line, match), relation: 'In context' }
      }
    }
  }
  if (proof.before === 'See also: ' && article.description?.toLowerCase().includes(other.title.toLowerCase())) {
    return { article: article.title, before: '', label: article.description, after: '' }
  }
  return proof
}

// Phrases denoting a discipline are useful when the generic field name
// is missing. Only a definition of the actual article can supply this cue.
const fields = new Map([
  ['music', /\bmusical (?:note|instrument|composition|notation|scale|genre|performance|ensemble|form|piece)\b/i],
  ['mathematics', /\bmathematical (?:concept|operation|theorem|proof|function|model|symbol)\b/i],
  ['chemistry', /\bchemical (?:reaction|element|compound|process|bond|equation)\b/i],
  ['physics', /\bphysical (?:law|quantity|phenomenon|constant|theory)\b/i],
  ['biology', /\bbiological (?:process|system|classification|science)\b/i],
  ['astronomy', /\bastronomical (?:object|body|phenomenon|unit)\b/i],
  ['art', /\bartistic (?:movement|technique|medium|style)\b/i],
])
export function fieldDefinition(source, other) {
  const field = fields.get(other.title.toLowerCase())
  if (!field) return null
  // A second sentence might be defining an example rather than the
  // article. Match the actual headword, including parenthetical glosses.
  const subject = escapePattern(base(source.title))
  const definition = new RegExp('^(?:(?:the |an? )?' + subject + 's?|it|they) (?:is|are|was|were) ((?:[\\w-]+ ){0,4})$', 'i')
  for (const sentence of source.sentences.slice(0, 2)) {
    const match = field.exec(sentence)
    if (!match) continue
    const prefix = sentence.slice(0, match.index).replace(/ \([^()]*\)/g, '').replace(/ or (?:an? )?[\w-]+ (?=is |are )/i, ' ')
    const modifiers = definition.exec(prefix)?.[1]
    if (modifiers !== undefined && !/\b(?:not|never|unlike|for|about|with|of|in|on|where|which)\b/i.test(modifiers)) {
      return { article: source.title, ...quote(sentence, match), relation: 'Field' }
    }
  }
  return null
}
