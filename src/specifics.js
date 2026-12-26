import { escapePattern, quote } from './wikitext.js'

// These checks use the original wording and article identities. Only an
// explicit action by the subject or participation in an event can finish.
// A category or object mentioned in a description is an intermediate stop.
const sentence = (article, text, match, relation) =>
  ({ article: article.title, ...quote(text, match), relation })

const negative = /\b(?:not|never|unlike|instead of|without|rather than|failed to)\b/i
const word = title => new RegExp('\\b' + escapePattern(title) + 's?\\b', 'i')
const ownTitle = page => page.title.replace(/ \([^()]+\)$/, '')
const pluralOf = noun => /fe?$/.test(noun) ? noun.replace(/fe?$/, 'ves') :
  /[^aeiou]y$/.test(noun) ? noun.slice(0, -1) + 'ies' : noun + (/(?:s|x|z|ch|sh)$/.test(noun) ? 'es' : 's')

// A technique used to make the film is different from one that was
// considered, abandoned or just mentioned in a review.
export function productionProof(work, technique) {
  const name = technique.title.toLowerCase()
  if (!/\b(?:film|movie|television series)\b/i.test(work.description) ||
      !/^(?:[a-z-]+ ){0,2}(?:animation|photography|cinematography|effects|editing|recording)$/.test(name)) return null
  const term = word(name)
  const lines = [...new Set(work.sentences.filter(s => term.test(s) && !negative.test(s)))]
  if (lines.length < 2) return null
  for (const line of lines) {
    const match = term.exec(line)
    if (!/\b(?:completed?|produced|created|provided|handled|finished) (?:the |its )?(?:final )?$/i.test(line.slice(0, match.index)) ||
        /\b(?:considered|abandoned|planned|proposed|could|would|cancelled|canceled)\b/i.test(line)) continue
    if (/^[,.;]|^ (?:for|in|on|of) /i.test(line.slice(match.index + match[0].length))) {
      return sentence(work, line, match, 'Production')
    }
  }
  return null
}

// A collectible or a place the player uses may appear only once. Require
// an in-game action on the noun itself, not a review or a launch event.
export function gameplayProof(work, subject) {
  const noun = subject.title.toLowerCase()
  if (!/\bvideo game\b/i.test(work.description) || !/^[a-z]{4,}$/.test(noun) ||
      !subject.everydayNames.includes(noun)) return null
  const term = new RegExp('\\b(?:' + noun + '|' + pluralOf(noun) + ')(?=[,.;]| (?:in|to|at|from|and|or|can|may|are|is) |$)')
  for (const line of work.sentences) {
    const match = term.exec(line)
    if (!match || negative.test(line) || /\b(?:cannot|real-world|charity|fundraiser|exhibition)\b/i.test(line)) continue
    const before = line.slice(0, match.index)
    const after = line.slice(match.index + match[0].length)
    const action = /\bplayers? (?:can |may |must )?(?:collect|trade|craft|catch|build|visit|donate)(?:s)? (?:an? |the |their )?$/i.test(before)
    const item = /\bitems? (?:such as|including) [\w, -]{0,55}$/i.test(before) &&
      /^ (?:can|may) be (?:collected|traded|crafted|donated|sold)\b/i.test(after)
    const place = /\bitems?\b.*\b(?:donated|sold|taken) to the (?:[a-z]+ )?$/i.test(before) &&
      work.sentences.some(other => other !== line && word(noun).test(other) && !negative.test(other))
    if (action || item || place) return sentence(work, line, match, 'Gameplay')
  }
  return null
}

// An ambiguous word may be both a verb and a physical output. Require
// independent descriptions of the output and quote the actual action.
export function outputProof(work, topic) {
  const noun = topic.title.toLowerCase()
  if (!/^(?:sound|light|heat|energy|electricity|radiation|vibration|pressure)$/.test(noun)) return null
  const pattern = new RegExp('\\b(?:produce|emit|generate|release)s? (?:[a-z]+ ){0,4}(' + noun +
    's?)(?=[,.;]| (?:from|in|at|on|of|when|that|by|with|through|and) |$)')
  let first
  for (const line of work.sentences) {
    if (!line.includes(noun) || negative.test(line) || /\b(?:no|cannot|could|might|would|unable to)\b/i.test(line)) continue
    const match = pattern.exec(line)
    if (!match) continue
    if (first && first.line !== line) return first.proof
    first = { line, proof: sentence(work, line,
      { 0: match[1], index: match.index + match[0].length - match[1].length }, 'Output') }
  }
  return null
}

// A size alone might refer to a workplace, a league, or support staff.
// Require the sport classification and a matching number of participants.
export function teamSize(activity, category) {
  if (category.title !== 'Team sport') return null
  const fields = [...activity.fields]
  if (!fields.some(line => /^Category: .*\bsport\b/i.test(line))) return null
  const size = fields.map(line => /^Team: (\d{1,2})\b/.exec(line)).find(Boolean)
  if (!size || Number(size[1]) < 2) return null
  const members = new RegExp('\\b' + size[1] + ' (?:team members|players|competitors)\\b', 'i')
  for (const line of activity.sentences) {
    const match = members.exec(line)
    if (match && !negative.test(line) && /\b(?:team|crew|side)\b/i.test(line)) {
      return sentence(activity, line, match, 'Team size')
    }
  }
  return null
}

function subjectNames(title) {
  // A surname can include particles that are capitalized at the
  // beginning of a sentence ("van ...", "de ...", "von ...").
  const words = title.split(' ')
  while (words.length > 1 && /^\p{Lu}/u.test(words[0])) words.shift()
  const surname = words.join(' ')
  return '(?:' + escapePattern(title) + '|' + escapePattern(surname[0].toUpperCase() + surname.slice(1)) + ')'
}

// A word in the description AND first sentence can be more reliable
// than an unrelated alternative interpretation elsewhere in the article.
export function definingUse(subject, other) {
  const name = other.title.toLowerCase()
  if (!/^[a-z]{3,}$/.test(name) || !subject.description ||
      !other.everydayNames.includes(name) || ownTitle(subject).toLowerCase().split(' ').includes(name)) return null
  const use = new RegExp('\\b(?:hold(?:s|ing)?|contain(?:s|ing)?|stor(?:e|es|ing)|carr(?:y|ies|ying)|' +
    'produc(?:e|es|ing)|measur(?:e|es|ing)|collect(?:s|ing)?|transport(?:s|ing)?) (?:[a-z-]+ ){0,2}(' + name + 's?)\\b')
  const line = subject.sentences[0] ?? ''
  const match = use.exec(line)
  if (!match || !use.test(subject.description.toLowerCase()) || negative.test(line) ||
      !word(ownTitle(subject)).test(line.slice(0, match.index)) ||
      subject.links.some(l => l.label === match[1] && l.target !== other.title)) return null
  return sentence(subject, line, { 0: match[1], index: match.index + match[0].length - match[1].length }, 'Purpose')
}

const media = {
  painting: ['painter', 'painted'], photography: ['photographer', 'photographed'],
  sculpture: ['sculptor', 'sculpted'], drawing: ['artist', 'drew'],
}

// An artist can paint a wall or draw a crowd. Look for an explicit
// depiction in prose, never a verb alone or an illustration caption.
export function depictionProof(subject, medium) {
  if (!/^(?:Painting|Drawing|Photography|Sculpture)$/.test(medium.title) ||
      !/^[A-Z][a-z]{2,}(?: [a-z]+)?$/.test(subject.title)) return null
  const work = medium.title === 'Photography' ? 'photograph' : medium.title.toLowerCase()
  const noun = subject.title.toLowerCase()
  const names = '(?:' + noun + '|' + pluralOf(noun) + ')'
  const portrayed = new RegExp('^(?:The )?' + names + ' (?:are|is|were|was|have been|has been) ' +
    '(?:often |frequently |commonly )?(?:depicted in|portrayed in|the subject of|a common subject of) ' +
    '(?:many |several |a series of )?(' + work + 's?)(?=[,.;]| by | from |$)', 'i')
  const appears = new RegExp('^(?:The )?' + names + ' (?:feature|appear)s? (?:[a-z]+ )?in (?:visual )?art\\b', 'i')
  let art
  for (const line of subject.sentences) {
    if (negative.test(line)) continue
    const match = portrayed.exec(line)
    if (match) return sentence(subject, line, { 0: match[1], index: match[0].length - match[1].length }, 'Depiction')
    if (!art && appears.test(line)) art = { article: subject.title, ...quote(line, /\bart\b/i.exec(line)) }
  }

  const depicts = new RegExp('\\b' + work + 's? (?:depict|portray)s? (?:an? |the )?(' + names + ')(?=[,.;]| and |$)', 'i')
  const example = new RegExp('(?:\\(|, )(?:or |and )?(' + names + ')(?=[,)])')
  for (const line of medium.sentences) {
    if (negative.test(line)) continue
    const direct = depicts.exec(line)
    const match = direct || (art && example.exec(line))
    if (!match || match[1] !== match[1].toLowerCase() ||
        medium.links.some(l => l.label === match[1] && l.target !== subject.title)) continue
    const index = match.index + match[0].length - match[1].length
    const proof = sentence(medium, line, { 0: match[1], index }, 'Depiction')
    if (direct) return proof
    // A list of objects in the definition of a genre needs independent
    // evidence that the subject appears in art. Keep both sources visible.
    if (/\bis a work of art depicting [^();]{1,100}\([^()]{0,65}$/.test(line.slice(0, index))) {
      return { ...proof, related: art }
    }
  }
  return null
}

// The artist's medium and the object they depicted are often separated
// by a verb. Require repeated evidence, an active subject and its role.
function genreProof(person, topic, actor) {
  const genre = /^([a-z]{4,}) (painting|photography|sculpture|drawing)$/i.exec(topic.title)
  if (!genre) return null
  const [role, verb] = media[genre[2].toLowerCase()]
  if (!word(role).test(person.description)) return null
  const object = genre[1].toLowerCase() + 's'
  const action = new RegExp('^' + actor + ' ' + verb + ' (?:several |many |numerous |multiple |a series of )?(' + object + ')\\b')
  const subject = new RegExp('\\b' + object + '\\b')
  const lines = person.sentences.filter(s => subject.test(s) && !negative.test(s))
  if (new Set(lines).size < 3) return null
  for (const line of lines) {
    const found = action.exec(line)
    if (found) return sentence(person, line, { 0: object, index: found[0].length - object.length }, 'Work in this genre')
  }
  return null
}

export function activityProof(person, topic) {
  if (!person.description || !person.title.includes(' ')) return null
  const title = ownTitle(person)
  const actor = subjectNames(title)
  const genre = genreProof(person, topic, actor)
  if (genre) return genre
  if (!/\b(?:born|1[0-9]{3}|20[0-9]{2})\b/.test(person.description)) return null
  for (const link of person.links) {
    if (link.target !== topic.title || link.label.toLowerCase() !== topic.title.toLowerCase()) continue
    if (!/^ (?:techniques|methods|exercises|drills) to [a-z]+\b/.test(link.after)) continue
    const line = link.before + link.label + link.after
    const i = person.sentences.indexOf(line)
    if (i < 0 || negative.test(link.before)) continue
    const named = new RegExp('^' + actor + ' ')
    const prior = person.sentences[i - 1] ?? ''
    const pronoun = /^(?:He|She|They) /.test(line) && named.test(prior) &&
      /^(?:included|trained|practiced|practised|worked|began|developed|used) /.test(prior.replace(named, ''))
    const subject = pronoun ? /^(?:He|She|They) / : named
    if (!subject.test(line) || !/^(?:used|adopted|practiced|practised) (?:traditional |modern |classical )?$/.test(
      link.before.replace(subject, ''))) continue
    return { article: person.title, before: link.before, label: link.label, after: link.after, relation: 'Practice' }
  }
  return null
}

// An event's own article can link to a specific competition, while the
// other article records the date the sport joined that event.
export function eventProof(event, sport) {
  const prefix = sport.title.toLowerCase() + ' at the '
  const tournaments = event.links.filter(l => l.target.toLowerCase().startsWith(prefix) &&
    l.label.toLowerCase() === sport.title.toLowerCase())
  if (!tournaments.length) return null
  // Both pages can point to the very same competition, each under the
  // other's name. Require the event to link its edition too, and the sport
  // to actually be described as participating.
  for (const { target } of tournaments) {
    const edition = target.slice(prefix.length)
    if (edition !== event.title && !event.links.some(l => l.target === edition || l.label === edition)) continue
    const link = sport.links.find(l => l.target === target && l.label === edition)
    if (!link || !word(sport.title).test(link.before) || negative.test(link.before) ||
        !/\b(?:featured|included|introduced|competed|event|part of)\b/i.test(link.before)) continue
    return { article: sport.title, before: link.before, label: link.label, after: link.after, relation: 'Participation' }
  }
  const names = [event.title, ...event.aliases].filter(alias => /^[A-Z][a-zA-Z ]{5,}$/.test(alias))
  for (const line of sport.sentences) {
    if (!line.startsWith(sport.title + ' ') && !/^(?:Men|Women)'s /.test(line)) continue
    const start = /^(?:(?:Men|Women)'s )?(.+?) was (?:first )?(?:included|added|introduced) (?:at|to|in) (?:the )?/.exec(line)
    if (start?.[1].toLowerCase() !== sport.title.toLowerCase()) continue
    const alias = names.find(name => line.slice(start[0].length).startsWith(name + ' '))
    if (alias && /\b(?:18|19|20)\d{2}\b/.test(line) && !negative.test(line)) {
      return sentence(sport, line, { 0: alias, index: start[0].length }, 'Participation')
    }
  }
  return null
}

// "Wolves live in forests" is a direct statement of habitat. A reference
// to another animal in the same article, a sighting or a simile isn't.
export function habitatProof(animal, habitat) {
  if (!/\b(?:species|genus|mammal|animal|bird|reptile|fish|insect|amphibian)\b/i.test(animal.description) ||
      !/^[A-Z][a-z]+$/.test(animal.title) || !/^[A-Z][a-z]+(?: [a-z]+)?$/.test(habitat.title)) return null
  const noun = animal.title
  const plural = pluralOf(noun)
  const where = new RegExp('^(?:' + plural + ' (?:live in|inhabit)|(?:The )?' + noun +
    ' (?:lives in|inhabits)) (?:the |a |an )?(' + habitat.title + 's?)(?=[,.]| or | and |$)', 'i')
  for (const line of animal.sentences) {
    const match = where.exec(line)
    if (match && !negative.test(line)) {
      return sentence(animal, line, { 0: match[1], index: match[0].length - match[1].length }, 'Habitat')
    }
  }
  return null
}

// Match a specialised activity to the tools it explicitly requires.
// The tool must also identify that field in its own introduction.
export function equipmentProof(activity, tool) {
  const field = /^[A-Z][a-z-]+ ([a-z]{5,})$/.exec(activity.title)?.[1]
  if (!field || !/^[A-Z][a-z]{3,}$/.test(tool.title) ||
      !word(field).test(activity.description) || !word(field).test(activity.sentences[0] ?? '')) return null
  const area = tool.links.find(l => l.target.toLowerCase() === field && l.label === field &&
    tool.sentences.slice(0, 3).some(s => s.includes(l.before + l.label + l.after.replace(/…$/, ''))))
  if (!area) return null
  const example = new RegExp('\\b' + tool.title.toLowerCase() + 's?(?= for | to |[,.])')
  for (const line of activity.sentences.slice(0, 5)) {
    const match = example.exec(line)
    if (match && !negative.test(line) && /\b(?:requires?|uses?) (?:[a-z]+ )?(?:equipment|tools|instruments), (?:such as|including) /.test(line.slice(0, match.index))) {
      return { ...sentence(activity, line, match, 'Equipment'),
        related: { article: tool.title, before: area.before, label: area.label, after: area.after } }
    }
  }
  return null
}

// Only a generic type of shop, never a brand. An article must explicitly
// say what the item is sold as and the shop must list that very category.
export function productProof(item, shop) {
  if (!/^[A-Z][a-z]+(?: [a-z]+)*$/.test(shop.title) || !/(?:market|shop|store)$/i.test(shop.title) ||
      !/\b(?:store|shop|retailer|market)\b/i.test(shop.description ?? '')) return null
  const subject = word(item.title)
  const evidence = (line, match, entry, listed) => ({ ...sentence(item, line, match, 'Sold as'),
    related: { article: shop.title, ...quote(entry, listed) } })
  for (const line of item.sentences) {
    const sold = /\bsold as ([a-z]{4,})\b/.exec(line)
    if (!sold || !subject.test(line.slice(0, sold.index)) || negative.test(line)) continue
    const type = sold[1]
    if (/^(?:goods|food|products?|items?|merchandise|part|well|such)$/.test(type)) continue
    const index = sold.index + 'sold as '.length
    const category = item.links.find(l => l.label === type && l.target.toLowerCase() === type)
    if (!category) continue
    const entry = shop.notes.find(s => s.toLowerCase().startsWith(type + ' (') && !negative.test(s))
    if (entry) return evidence(line, { 0: type, index }, entry, { 0: entry.slice(0, type.length), index: 0 })
  }
  // Alternatively, require a commercial category in BOTH descriptions
  // of the item, and a store inventory that explicitly names it.
  const lead = item.sentences[0] ?? ''
  const category = /\bcommercially (?:important|valuable) (?:[a-z-]+ ){0,3}([a-z]{4,})$/i.exec(item.description ?? '')
  if (!category || !subject.test(lead) || !/commercially (important|valuable)/i.test(lead) || negative.test(lead)) return null
  const name = word(category[1])
  const match = name.exec(lead)
  if (!match || match.index > 150) return null
  for (const entry of [...shop.sentences, ...shop.notes]) {
    const listed = name.exec(entry)
    if (listed && !negative.test(entry) && /\b(?:retailing|sells|selling|stocks|stocking)\b/i.test(entry.slice(0, listed.index))) {
      return evidence(lead, match, entry, listed)
    }
  }
  return null
}

// A rule for a class can describe a subtype. Require the type in both
// the definition and the short description. Unlike a shared category,
// the rule itself must explicitly name what is regulated.
export function classRule(subtype, item) {
  const lead = subtype.sentences[0] ?? ''
  if (!subtype.description || !word(subtype.title).test(lead) || negative.test(lead)) return null
  for (const line of item.sentences) {
    const found = /^(?:On|In|Aboard) ([a-z]{4,}), /.exec(line)
    if (!found || negative.test(line)) continue
    const type = found[1].replace(/(?<!s)s$/, '')
    if (type === subtype.title.toLowerCase() || !word(type).test(subtype.description)) continue
    const definition = new RegExp('\\bis an? (?:[a-z-]+ ){0,3}(' + type + ')(?= (?:that|which|with|used|for|designed)|[,.])').exec(lead)
    if (!definition) continue
    const rule = /\b(?:is|are|must be) (?:regulated|restricted|allowed|required|permitted|limited)\b/.exec(line)
    if (!rule || rule.index > 96) continue
    const names = [item.title, ...item.aliases].map(n => n.toLowerCase())
    if (!names.some(n => /^[a-z]{4,}$/.test(n) && word(n).test(item.sentences[0] ?? '') &&
        word(n).test(line.slice(found[0].length, rule.index)))) continue
    const match = { 0: type, index: definition.index + definition[0].length - type.length }
    return { ...sentence(item, line, { 0: found[1], index: found[0].indexOf(found[1]) }, 'Class rule'),
      related: { article: subtype.title, ...quote(lead, match) } }
  }
  return null
}
