// Guesses how much a link matters to the article it is in. Wikipedia gives this
// away: things that matter are in the introduction and keep being mentioned.

const BASE_COST = 5
const INTRO_BONUS = 2
const MENTION_BONUS = 0.8
const MAX_MENTION_BONUS = 2.4
const LIST_PENALTY = 1.5
const CROWD_SIZE = 5
const CROWD_PENALTY = 0.4
const MAX_CROWD_PENALTY = 2
const FRAGMENT_LENGTH = 45
const FRAGMENT_PENALTY = 1.5
const MIN_COST = 0.5
const SMALL_WORDS = new Set(['the', 'and', 'for', 'from', 'with'])

export const catchAll = before => /\b(?:and|or|among) (?:various |many )?other $/i.test(before)

const wordsOf = (text) => text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []

export function countWords(text) {
  const counts = new Map()
  for (const word of wordsOf(text)) counts.set(word, (counts.get(word) ?? 0) + 1)
  return counts
}

/** A name comes up about as often as its rarest word does. */
function countMentions(title, wordCounts) {
  const words = wordsOf(title.replace(/\s*\(.*\)$/, '')).filter((w) => !SMALL_WORDS.has(w))
  return words.length ? Math.max(1, Math.min(...words.map((w) => wordCounts.get(w) ?? 1))) : 1
}

export function linkCost(title, { isIntro, isListItem, linksInSentence, sentenceLength }, wordCounts) {
  const mentions = Math.min(MAX_MENTION_BONUS, MENTION_BONUS * Math.log2(countMentions(title, wordCounts)))
  const crowd = Math.min(MAX_CROWD_PENALTY, Math.max(0, linksInSentence - CROWD_SIZE) * CROWD_PENALTY)
  const cost = BASE_COST - mentions + crowd
    - (isIntro ? INTRO_BONUS : 0)
    + (isListItem ? LIST_PENALTY : 0)
    + (sentenceLength < FRAGMENT_LENGTH ? FRAGMENT_PENALTY : 0)
  return Math.max(MIN_COST, cost)
}
