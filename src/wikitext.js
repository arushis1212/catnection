import { EVERYDAY_WORDS } from './everyday-words.js'
import { countWords, linkCost } from './closeness.js'

// Turns raw Wikipedia markup into links, each with the sentence it appears in
// and a cost: how loosely the link is tied to the article (lower is closer).

const CLOSING_SECTION = /^(?:see also|gallery|further reading|external links|works cited|(?:.*\s)?(?:references|notes|footnotes|citations|sources|bibliography))$/i
/** Templates that hold facts. Most others are formatting or footnotes. */
const FACT_TEMPLATE = /^\s*(?:[\w ]*box\b|main\b|further\b|see also|quote|blockquote|cquote|multiple image)/i
const PICTURE_OPTION = /^(?:thumb|thumbnail|frame|frameless|border|left|right|center|none|upright|\d+px)$/i
const FILE_NAME = /\.(?:jpe?g|png|svg|gif|webp|tiff?|webm|og[gav]|mp[34])\b/i
const LABELLED = /^([a-z][\w -]{0,40}?)\s*=\s*([\s\S]*)$/i
const LAYOUT_SETTING = /^(?:\w*(?:style|width|align|class|span|size)|scope|bgcolor|border|wrap|id|cell\w+|data-.*)$/i
const UNHELPFUL_LABEL = /caption|alt|image|text|quote|title|name|header|footer|label|data|sign|source/i
const REMOVED_ELEMENTS = 'ref|gallery|math|timeline|syntaxhighlight|imagemap|score|chem|pre|graph|mapframe'
/** Brackets that held a pronunciation or a translation, and are now all commas. */
const EMPTIED_ASIDE = /[,;]\s*[,;]|\bor\s*[,;]|^\([\s,;]*\)$/
/** Stands in for the bar inside a link, so templates and tables can be split at their own bars. */
const LINK_BAR = '\u0001'
const OTHER_NAMESPACE = /^:|^(file|image|category|wikt|wiktionary|wikipedia|wp|help|template|portal|special|user|talk|draft|module|mediawiki|commons|c|s|q|d|b|n|v|species|wikisource|wikiquote|[a-z]{2}):(?!\s)/i
const ABBREVIATION = /(?:^|[\s(."“])(?:[A-Z]|Dr|Mr|Mrs|Ms|St|Jr|Sr|Gen|Sen|Rep|Gov|Lt|Col|Capt|Prof|Rev|No|vs|c|ca|approx|e\.g|i\.e|etc|Inc|Ltd|Co|Mt|Ft)\.$/
const LINK = /\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]([a-z]*)/g
const MAX_CONTEXT = 150
/** Enough markup around a link to leave MAX_CONTEXT letters once it is tidied. */
const MARKUP_AROUND = 1500

export function normalizeTitle(raw) {
  const title = raw.split('#')[0].replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
  return title.charAt(0).toUpperCase() + title.slice(1)
}

export const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Separates balanced open…close blocks, which regular expressions cannot nest, from the text around them. */
function separateBlocks(text, open, close) {
  const edge = new RegExp(`${escapePattern(open)}|${escapePattern(close)}`, 'g')
  const outside = []
  const inside = []
  let depth = 0
  let from = 0
  for (let match = edge.exec(text); match; match = edge.exec(text)) {
    const isOpening = match[0] === open
    if (isOpening ? depth === 0 : depth === 1) {
      (isOpening ? outside : inside).push(text.slice(from, match.index))
      from = edge.lastIndex
    }
    if (isOpening) depth += 1
    else if (depth > 0) depth -= 1
  }
  // A block that is never closed is a typo, so what follows it is kept.
  return { outside: [...outside, text.slice(from)].join(''), inside }
}

/** Separates pictures, whose captions can contain links of their own. */
function separatePictures(text) {
  const opener = /\[\[(?:File|Image):/gi
  const outside = []
  const inside = []
  let from = 0
  for (let match = opener.exec(text); match; match = opener.exec(text)) {
    outside.push(text.slice(from, match.index))
    from = endOfPicture(text, match.index)
    inside.push(text.slice(match.index + 2, from).replace(/\]\]$/, ''))
    opener.lastIndex = from
  }
  return { outside: [...outside, text.slice(from)].join(''), inside }
}

/** A picture that is never closed, because of a typo, ends with its line and not with the article. */
function endOfPicture(text, start) {
  const edge = /\[\[|\]\]|\n(?=\n|==)/g
  edge.lastIndex = start
  let depth = 0
  for (let match = edge.exec(text); match && match[0] !== '\n'; match = edge.exec(text)) {
    depth += match[0] === '[[' ? 1 : -1
    if (depth === 0) return edge.lastIndex
  }
  const lineEnd = text.indexOf('\n', start)
  return lineEnd === -1 ? text.length : lineEnd
}

/** Splits off what closes an article, such as "References". A "Sources" section higher up, like Hamlet's, is not the end. */
function splitClosing(text) {
  const headings = [...text.matchAll(/^==([^=\n].*?)==[ \t]*$/gm)]
  let end = text.length
  let seeAlso = ''
  for (const heading of headings.reverse()) {
    const name = heading[1].trim()
    if (!CLOSING_SECTION.test(name)) break
    if (/^see also$/i.test(name)) seeAlso = text.slice(heading.index + heading[0].length, end)
    end = heading.index
  }
  return { body: text.slice(0, end), seeAlso }
}

/** What a template shows, unless that is a setting like "link=no". */
const wordsOnly = (_, shown) => (/^\s*\w+\s*=/.test(shown) ? '' : shown)

/** Keeps the words of the few templates that usually sit inside sentences. */
const unwrapTemplates = (text) => text
  .replace(/\{\{(?:nbsp|nbs|space)\}\}/gi, ' ')
  .replace(/\{\{'(s?)\}\}/gi, "'$1")
  .replace(/\{\{(?:[ns]?dash|(?:spaced )?(?:en|em|n) ?dash|snd|spnd)\}\}/gi, ' – ')
  .replace(/\{\{(?:langx?|transl|transliteration)\|[^{}|]*\|([^{}|]*)(?:\|[^{}]*)?\}\}/gi, wordsOnly)
  .replace(/\{\{(?:nihongo|nowrap|nobr|ill|circa|lang-[\w-]+)\|([^{}|]*)(?:\|[^{}]*)?\}\}/gi, wordsOnly)
  .replace(/\{\{(?:convert|cvt)\|([^{}|]*)\|(to|and|or|by|x|-|–)\|([^{}|]*)\|([^{}|]*)(?:\|[^{}]*)?\}\}/gi, '$1 $2 $3 $4')
  .replace(/\{\{(?:convert|cvt)\|([^{}|]*)\|([^{}|]*)(?:\|[^{}]*)?\}\}/gi, '$1 $2')

/** Removes footnotes, formulas and the like with all they hold. One that is never closed only loses its tag. */
function withoutElements(text) {
  const opening = new RegExp(`<(${REMOVED_ELEMENTS})\\b[^<>]*>`, 'gi')
  const neverClosed = new Set()
  const kept = []
  let from = 0
  for (let match = opening.exec(text); match; match = opening.exec(text)) {
    const name = match[1].toLowerCase()
    const closing = new RegExp(`</${name}\\s*>`, 'gi')
    closing.lastIndex = opening.lastIndex
    const isAlone = match[0].endsWith('/>') || neverClosed.has(name)
    const hasEnd = !isAlone && closing.test(text)
    if (!isAlone && !hasEnd) neverClosed.add(name)
    kept.push(text.slice(from, match.index))
    from = hasEnd ? closing.lastIndex : opening.lastIndex
    opening.lastIndex = from
  }
  return [...kept, text.slice(from)].join('')
}

const hideLinkBars = (text) => text.replace(/\[\[(?!File:|Image:)([^[\]|]+)\|/gi, `[[$1${LINK_BAR}`)
const showLinkBars = (text) => text.replaceAll(LINK_BAR, '|')

const withoutFormatting = (markup) => markup
  .replace(/<br\s*\/?>/gi, ' ')
  // Only real tags: "<5 km" is a sentence, not the start of one.
  .replace(/<\/?[a-z][^<>]*>/gi, '')
  .replace(/'{2,}/g, '')
  .replace(/&nbsp;/g, ' ')
  .replace(/&[mn]dash;/g, '–')
  .replace(/&amp;/g, '&')

/** Takes an article apart into its sentences and the blocks beside them. */
function dissect(wikitext) {
  const visible = withoutElements(wikitext.replace(/<!--[\s\S]*?(?:-->|$)/g, ''))
  const { body, seeAlso } = splitClosing(unwrapTemplates(hideLinkBars(visible)))
  const templates = separateBlocks(body, '{{', '}}')
  const tables = separateBlocks(templates.outside, '{|', '|}')
  const pictures = separatePictures(tables.outside)
  return {
    prose: showLinkBars(withoutFormatting(pictures.outside)).replace(/\[\[Category:[^\]\n]*\]\]/gi, ''),
    factBoxes: templates.inside.filter((block) => FACT_TEMPLATE.test(block)).map(withoutFormatting),
    otherBlocks: [...tables.inside, ...pictures.inside].map(withoutFormatting),
    seeAlso: `\n${withoutFormatting(seeAlso)}`,
  }
}

/** Reads "spouse1 = X" as "Spouse: X", and leaves out labels like "caption". */
function withLabel(label, note) {
  if (!label || UNHELPFUL_LABEL.test(label)) return note
  const words = label.replace(/[_\d]+/g, ' ').trim()
  return words ? `${words.charAt(0).toUpperCase()}${words.slice(1)}: ${note}` : note
}

/** Splits a fact box, table, caption or list into readable pieces. What comes first is only its type or file name. */
function notesIn(block, { hasLabels }) {
  // Embedded players and recordings bring their own metadata. For
  // example the type of a voice clip isn't a person's occupation.
  if (hasLabels && /\{\{/.test(block)) {
    const nested = separateBlocks(block, '{{', '}}')
    for (const child of nested.inside) {
      if (/^\s*(?:listen|audio|video|external media|infobox)\b/i.test(child)) {
        block = block.replace('{{' + child + '}}', '')
      }
    }
  }
  const pieces = block.split(/\{\{[^{}|\n]*|\}\}|\|\||!!|\||\n\s*!?/).slice(1).map((piece) => piece.replace(/^[\s*#:;-]+/, ''))
  let label = ''
  return pieces.flatMap((piece) => {
    const [, key, value = piece] = LABELLED.exec(piece) ?? []
    if (key && LAYOUT_SETTING.test(key)) return []
    label = key ?? label
    const note = showLinkBars(value).trim()
    const roster = hasLabels && /^team$/i.test(label) && /^\d{1,2}$/.test(note)
    const isReadable = roster || /\p{L}/u.test(note) && !PICTURE_OPTION.test(note) && !FILE_NAME.test(note)
    return isReadable ? [hasLabels ? withLabel(label, note) : note] : []
  })
}

const isInsideLink = (text) => text.lastIndexOf('[[') > text.lastIndexOf(']]')

/** Splits a line into sentences without breaking on "John F." or "Dr.". */
function splitSentences(line) {
  const pieces = line.split(/(?<=[.!?]["”)]?)\s+(?=[A-Z0-9"“([])/)
  return pieces.reduce((sentences, piece) => {
    const last = sentences.at(-1)
    return last && (ABBREVIATION.test(last) || isInsideLink(last))
      ? [...sentences.slice(0, -1), `${last} ${piece}`]
      : [...sentences, piece]
  }, [])
}

const tidy = (text) => text
  .replace(LINK, (_, target, label, ending) => (label || target) + ending)
  .replace(/\[https?:[^\s\][]*(?:\s+([^\][]*))?\]/g, '$1')
  .replace(/\([^()]{0,300}\)/g, (aside) => (EMPTIED_ASIDE.test(aside) ? '' : aside))
  .replace(/\s+/g, ' ')
  .replace(/ ([,.;:])/g, '$1')
  .replace(/(?<!\.)\.\.(?!\.)/g, '.')

function shortenStart(text) {
  if (text.length <= MAX_CONTEXT) return text
  return `…${text.slice(-MAX_CONTEXT).replace(/^\S*\s/, '')}`
}

function shortenEnd(text) {
  if (text.length <= MAX_CONTEXT) return text
  return `${text.slice(0, MAX_CONTEXT).replace(/\s\S*$/, '')}…`
}

function linksInSentence({ sentence, isIntro, isListItem }, wordCounts) {
  const matches = [...sentence.matchAll(LINK)]
  return matches
    .filter(([, target]) => !OTHER_NAMESPACE.test(target.trim()) && normalizeTitle(target))
    .map((match) => {
      const target = normalizeTitle(match[1])
      const end = match.index + match[0].length
      const context = { isIntro, isListItem, linksInSentence: matches.length, sentenceLength: sentence.length }
      return {
        target,
        before: shortenStart(tidy(sentence.slice(Math.max(0, match.index - MARKUP_AROUND), match.index)).trimStart()),
        label: (match[2] || match[1]).trim() + match[3],
        after: shortenEnd(tidy(sentence.slice(end, end + MARKUP_AROUND)).trimEnd()),
        cost: linkCost(target, context, wordCounts),
      }
    })
}

/** Every sentence of the text, with its links still marked up. */
function sentencesIn(prose) {
  const lines = prose.split('\n')
  const firstHeading = lines.findIndex((line) => line.startsWith('=='))
  const introEnd = firstHeading === -1 ? lines.length : firstHeading
  return lines.flatMap((raw, i) => {
    const line = raw.replace(/^[*#:;]+\s*/, '').trim()
    // Lines that start with a bar are what a broken table left behind.
    if (!line || /^[=|!]/.test(line)) return []
    const place = { isIntro: i < introEnd, isListItem: /^[*#]/.test(raw) }
    return splitSentences(line).map((sentence) => ({ sentence, ...place }))
  })
}

// Count the complete name in distinct sentences. Counting each word of a
// multiword title separately makes a single historical aside look important.
const searchable = (text) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

function repeatedInProse(sentences) {
  const prose = sentences.filter(({ isListItem }) => !isListItem)
    .map(({ sentence }) => searchable(tidy(sentence))).join('\n')
  const repeated = new Map()
  return (target) => {
    if (!repeated.has(target)) {
      const name = searchable(target)
      const first = prose.indexOf(name)
      const next = first < 0 ? -1 : prose.indexOf('\n', first)
      repeated.set(target, next >= 0 && prose.includes(name, next))
    }
    return repeated.get(target)
  }
}

export function extractLinks(wikitext) {
  const { prose } = dissect(wikitext)
  const wordCounts = countWords(prose)
  const sentences = sentencesIn(prose)
  const repeated = repeatedInProse(sentences)
  return sentences.flatMap((found, index) => {
    const links = linksInSentence(found, wordCounts)
    const opening = found.isIntro && index < 2 && !found.isListItem
      && !isEnumeration(found.sentence, [...found.sentence.matchAll(LINK)])
    return links.map((link) => {
      const common = EVERYDAY_WORDS.has(link.target.toLowerCase())
      if (opening || (!common && !found.isListItem && repeated(link.target))) return link
      return { ...link, isPassing: true }
    })
  })
}

/** The first thing each line links to, which on a page of meanings is what the line is about. */
export const firstLinks = (wikitext) => [...new Set(dissect(wikitext).prose.split('\n')
  .flatMap((line) => extractLinks(line).slice(0, 1).map(({ target }) => target)))]

/** What a reader sees: the sentences, and the notes beside them with their links. */
export function readArticle(wikitext) {
  const { prose, factBoxes, otherBlocks, seeAlso } = dissect(wikitext)
  const passages = sentencesIn(prose)
  // Later boxes can describe an entirely different person, work or company.
  const boxIndex = factBoxes.findIndex(block => /^\s*Infobox\b/i.test(block))
  const fields = new Set()
  const notes = [
    ...passages.filter((p) => p.isListItem).map((p) => p.sentence),
    ...factBoxes.flatMap((block, index) => {
      const rows = notesIn(block, { hasLabels: true })
      if (index === boxIndex && /^\s*\{\{\s*Infobox\b/im.test(wikitext.split(/^==/m, 1)[0])) {
        for (const row of rows) fields.add(row)
      }
      return rows
    }),
    ...otherBlocks.flatMap((block) => notesIn(block, { hasLabels: false })),
    ...notesIn(seeAlso, { hasLabels: false }).map((note) => `See also: ${note}`),
  ]
  return {
    sentences: passages.filter((p) => !p.isListItem).map(({ sentence }) => tidy(sentence).trim()),
    notes: notes.map((note) => tidy(note).trim()),
    fields: new Set([...fields].map(row => tidy(row).trim())),
    noteLinks: notes.flatMap((sentence) => {
      const links = linksInSentence({ sentence }, new Map())
      if (fields.has(sentence)) {
        for (const link of links) link.inInfobox = true
      }
      return links
    }),
  }
}

// For separate passages, require both a shared word in the link labels
// and a different, distinctive word in the surrounding text.
const COMMON_CONTEXT = /^(?:between|through|including|another|several|example|following|different|because|without|however)$/
function contextKeys({ label, before, after }) {
  const labels = label.toLowerCase().match(/\p{L}{4,}/gu) ?? []
  const context = `${before} ${after}`.toLowerCase().match(/\p{L}{7,}/gu) ?? []
  const distinctive = context.filter((word) => !labels.includes(word) && !EVERYDAY_WORDS.has(word) && !COMMON_CONTEXT.test(word))
  return labels.flatMap((name) => distinctive.map((word) => `${name} ${word}`))
}

function aroundLinks(sentence, start, last = start) {
  const end = last.index + last[0].length
  return {
    before: shortenStart(tidy(sentence.slice(0, start.index)).trimStart()),
    label: tidy(sentence.slice(start.index, end)),
    after: shortenEnd(tidy(sentence.slice(end)).trimEnd()),
  }
}

function isEnumeration(sentence, links) {
  let adjacent = 0
  for (let i = 1; i < links.length; i += 1) {
    const previous = links[i - 1]
    const gap = sentence.slice(previous.index + previous[0].length, links[i].index).trim()
    adjacent = /^(?:,|,?\s*(?:and|or))$/i.test(gap) ? adjacent + 1 : 0
    if (adjacent >= 2) return true
  }
  return false
}

/** A shared source must actually discuss the pair, beyond listing both links. */
export function findSharedLink(wikitext, firstTitles, secondTitles) {
  const { prose, otherBlocks } = dissect(wikitext)
  const contexts = new Map()
  let paired = null
  const captions = otherBlocks.filter((block) => /^(?:File|Image):/i.test(block))
    .flatMap((block) => notesIn(block, { hasLabels: false }))
  const passages = sentencesIn(prose).filter(({ isListItem }) => !isListItem).map(({ sentence }) => sentence)
  for (const sentence of [...passages, ...captions]) {
    const links = [...sentence.matchAll(LINK)]
    if (!links.length || links.length > 6 || isEnumeration(sentence, links)) continue
    const first = links.find((link) => firstTitles.has(normalizeTitle(link[1])))
    const second = links.find((link) => secondTitles.has(normalizeTitle(link[1])))
    if (first === second) continue
    if (first && second) {
      const [earlier, later] = first.index < second.index ? [first, second] : [second, first]
      const passage = aroundLinks(sentence, earlier, later)
      if (passage.label.length <= MAX_CONTEXT) return passage
      continue
    }
    if (paired) continue
    const passage = aroundLinks(sentence, first ?? second)
    for (const key of contextKeys(passage)) {
      const previous = contexts.get(key)
      if (previous && previous.isFirst !== Boolean(first)) {
        paired = first ? { ...passage, related: previous.passage } : { ...previous.passage, related: passage }
        break
      }
      contexts.set(key, { isFirst: Boolean(first), passage })
    }
  }
  return paired
}

/** Cuts a passage in three around a match, keeping only what is near it. */
export const quote = (passage, { 0: label, index }) => ({
  before: shortenStart(passage.slice(0, index)), label, after: shortenEnd(passage.slice(index + label.length)),
})
