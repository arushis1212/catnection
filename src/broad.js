import { BIG_CITIES, BROAD_TOPICS, COUNTRIES, REGIONS, SAD_TOPICS, US_STATES } from './broad-titles.js'

// Pages like "Japan" or "1963" link to nearly everything, so passing through them says nothing.

const PLACES = new Set([...COUNTRIES, ...REGIONS, ...US_STATES, ...BIG_CITIES])
const TOPICS = new Set(BROAD_TOPICS)
const SAD = new Set(SAD_TOPICS)

const DATE_PATTERN = /^\d+s?( BC)?$|^\d+(st|nd|rd|th)[ -]century|^(January|February|March|April|May|June|July|August|September|October|November|December)( \d+)?$|^\d{4} in /
const TOPIC_PATTERN = /^(List|Lists|Outline|Index|Timeline|History|Demographics|Economy|Culture) of |[a-zōū] (era|period|dynasty)$| Party( \((?!film|band|album|song)[^)]+\))$|^(Democratic|Republican|Labour|Conservative|Communist) Party|^United States (Department|Secretary) of |language$|^\w+ English$|\(disambiguation\)$/

/**
 * Why a title is too broad to be a stop: "place", "date", "topic" or "sad",
 * or null when it is fine. The reason matters because the game explains itself,
 * and what suits a country does not suit a faith or a tragedy.
 */
export function whyTooBroad(title) {
  if (PLACES.has(title)) return 'place'
  if (DATE_PATTERN.test(title) && !/^\d{1,2}$/.test(title)) return 'date'
  if (SAD.has(title)) return 'sad'
  return TOPICS.has(title) || TOPIC_PATTERN.test(title) ? 'topic' : null
}

export const isTooBroad = (title) => whyTooBroad(title) !== null

const PLACE_KIND = '(?:city|town|village|municipality|commune|capital|county|state|province|prefecture|region|district|borough|suburb|neighbou?rhood|country|island|territory|settlement|metropolis|conurbation|area)'
const PLACE_DESCRIPTION = new RegExp(`^(?:[\\w.,-]+ ){0,4}${PLACE_KIND}(?:$|,| (?:in|of|on|and|located|within)\\b)`, 'i')

/** Towns, regions and countries, judged by title or by Wikipedia's short description. */
export const isPlace = (title, description) =>
  PLACE_DESCRIPTION.test(description) || /^[^,(]+, \p{Lu}[\p{L} .]+$/u.test(title)
