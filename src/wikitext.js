import { countWords, linkCost } from './closeness.js'

// Turns raw Wikipedia markup into links, each with the sentence it appears in
// and a cost: how loosely the link is tied to the article (lower is closer).

const END_SECTIONS = /^==\s*(see also|references|notes|footnotes|citations|sources|bibliography|further reading|external links|works cited)\s*==\s*$/im
const OTHER_NAMESPACE = /^:|^(file|image|category|wikt|wiktionary|wikipedia|wp|help|template|portal|special|user|talk|draft|module|mediawiki|commons|c|s|q|d|b|n|v|species|wikisource|wikiquote|[a-z]{2}):(?!\s)/i
const ABBREVIATION = /(?:^|[\s(."“])(?:[A-Z]|Dr|Mr|Mrs|Ms|St|Jr|Sr|Gen|Sen|Rep|Gov|Lt|Col|Capt|Prof|Rev|No|vs|c|ca|approx|e\.g|i\.e|etc|Inc|Ltd|Co|Mt|Ft)\.$/
const LINK = /\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]([a-z]*)/g
const MAX_CONTEXT = 150

export function normalizeTitle(raw) {
  const title = raw.split('#')[0].replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
  return title.charAt(0).toUpperCase() + title.slice(1)
}

/** Removes balanced open…close blocks, which regular expressions cannot nest. */
function stripBlocks(text, open, close) {
  let depth = 0
  let kept = ''
  for (let i = 0; i < text.length;) {
    if (text.startsWith(open, i)) {
      depth += 1
      i += open.length
    } else if (depth > 0 && text.startsWith(close, i)) {
      depth -= 1
      i += close.length
    } else {
      if (depth === 0) kept += text[i]
      i += 1
    }
  }
  return kept
}

/** Removes images, whose captions can contain links of their own. */
function stripFiles(text) {
  const opener = /\[\[(?:File|Image):/gi
  const kept = []
  let from = 0
  for (let match = opener.exec(text); match; match = opener.exec(text)) {
    kept.push(text.slice(from, match.index))
    from = endOfLink(text, match.index)
    opener.lastIndex = from
  }
  return [...kept, text.slice(from)].join('')
}

function endOfLink(text, start) {
  const bracket = /\[\[|\]\]/g
  bracket.lastIndex = start
  let depth = 0
  for (let match = bracket.exec(text); match; match = bracket.exec(text)) {
    depth += match[0] === '[[' ? 1 : -1
    if (depth === 0) return bracket.lastIndex
  }
  return text.length
}

/** Keeps the words of the few templates that usually sit inside sentences. */
const unwrapTemplates = (text) => text
  .replace(/\{\{(?:lang|transl|transliteration)\|[^{}|]*\|([^{}|]*)[^{}]*\}\}/gi, '$1')
  .replace(/\{\{(?:nihongo|nowrap|nobr)\|([^{}|]*)[^{}]*\}\}/gi, '$1')
  .replace(/\{\{(?:convert|cvt)\|([^{}|]*)\|([^{}|]*)[^{}]*\}\}/gi, '$1 $2')

function toPlainMarkup(wikitext) {
  const end = wikitext.search(END_SECTIONS)
  const body = (end === -1 ? wikitext : wikitext.slice(0, end))
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<(ref|gallery|math|timeline|syntaxhighlight)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const withoutTemplates = stripBlocks(unwrapTemplates(body), '{{', '}}')
  return stripFiles(stripBlocks(withoutTemplates, '{|', '|}'))
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&[mn]dash;/g, '–')
    .replace(/&amp;/g, '&')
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
  .replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1')
  .replace(/\((?:[^()]*(?:[,;]\s*[,;]|\bor\s*[,;])[^()]*|[\s,;]*)\)/g, '')
  .replace(/\s+([,.;:])/g, '$1')
  .replace(/\s+/g, ' ')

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
      const context = { isIntro, isListItem, linksInSentence: matches.length, sentenceLength: sentence.length }
      return {
        target,
        before: shortenStart(tidy(sentence.slice(0, match.index)).trimStart()),
        label: (match[2] || match[1]).trim() + match[3],
        after: shortenEnd(tidy(sentence.slice(match.index + match[0].length)).trimEnd()),
        cost: linkCost(target, context, wordCounts),
      }
    })
}

export function extractLinks(wikitext) {
  const text = toPlainMarkup(wikitext)
  const wordCounts = countWords(text)
  const lines = text.split('\n')
  const firstHeading = lines.findIndex((line) => line.startsWith('=='))
  const introEnd = firstHeading === -1 ? lines.length : firstHeading
  return lines.flatMap((raw, i) => {
    const line = raw.replace(/^[*#:;]+\s*/, '').trim()
    if (!line || line.startsWith('=')) return []
    const place = { isIntro: i < introEnd, isListItem: /^[*#]/.test(raw) }
    return splitSentences(line).flatMap((sentence) => linksInSentence({ sentence, ...place }, wordCounts))
  })
}

const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const MIN_MENTION_LENGTH = 3

/**
 * Finds a sentence that names something without linking to it. Titles such as
 * "Her (film)" are skipped, since the bare word usually means something else.
 */
export function findMention(wikitext, title) {
  if (title.length < MIN_MENTION_LENGTH || title.endsWith(')')) return null
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapePattern(title)}(?![\\p{L}\\p{N}])`, 'u')
  if (!pattern.test(wikitext)) return null
  for (const line of toPlainMarkup(wikitext).split('\n')) {
    if (line.startsWith('=') || !pattern.test(line)) continue
    for (const sentence of splitSentences(line.replace(/^[*#:;]+\s*/, '')).map(tidy)) {
      const match = pattern.exec(sentence)
      if (match) {
        return {
          before: shortenStart(sentence.slice(0, match.index)),
          label: match[0],
          after: shortenEnd(sentence.slice(match.index + match[0].length)),
        }
      }
    }
  }
  return null
}
