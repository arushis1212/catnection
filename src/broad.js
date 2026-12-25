// Pages like "Japan" or "1963" link to nearly everything, so routes through them are dull.

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

function countryNames() {
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
  return LETTERS.flatMap((a) => LETTERS.map((b) => names.of(a + b))).filter(Boolean)
}

const BROAD_TITLES = new Set([
  ...countryNames(),
  'Africa', 'Antarctica', 'Asia', 'Europe', 'North America', 'South America', 'Latin America', 'Oceania',
  'East Asia', 'Southeast Asia', 'South Asia', 'Middle East', 'Western world', 'England', 'Scotland', 'Wales',
  'Great Britain', 'British Empire', 'Soviet Union', 'United States of America', 'USA', 'U.S.', 'UK', 'EU',
  'Turkey', 'Czech Republic', 'Hong Kong', 'Americans', 'Federal government of the United States',
  'London', 'Paris', 'New York City', 'New York (state)', 'Los Angeles', 'Chicago', 'Washington, D.C.', 'San Francisco',
  'Tokyo', 'Rome', 'Berlin', 'Moscow', 'Beijing', 'Shanghai', 'Sydney', 'Toronto', 'Vienna', 'California', 'Texas',
  'Florida', 'Massachusetts', 'Manhattan',
  'World War I', 'World War II', 'Second World War', 'Western Europe', 'Eastern Europe', 'Central Europe', 'Northern Europe', 'Southern Europe',
  'Catholic Church', 'Catholicism', 'Protestantism', 'Buddhism', 'Hinduism', 'Bible', 'Christmas', 'Holy See',
  'Latin', 'Greek mythology', 'Ancient Greece', 'Ancient Rome', 'Human', 'Humans', 'Homo sapiens', 'Library of Congress',
  'Jews', 'Muslims', 'Christians', 'African Americans', 'Native Americans in the United States', 'Arabs',
  'United States Senate', 'United States Congress', 'Pacific Ocean', 'Atlantic Ocean', 'Indian Ocean', 'Middle Ages', 'Ancient Greek',
  'COVID-19 pandemic', 'COVID-19', 'Christianity', 'Islam', 'Judaism',
  'The New York Times', 'The Washington Post', 'The Guardian', 'The Wall Street Journal', 'Time (magazine)',
  'BBC', 'BBC News', 'CNN', 'NPR', 'NBC', 'CBS', 'NBC News', 'CBS News', 'ABC News', 'Associated Press', 'Reuters',
  'Forbes', 'USA Today', 'Los Angeles Times', 'Wikipedia', 'YouTube', 'Twitter', 'Facebook', 'Instagram',
])

// Nobody wants these as a stop on a silly map.
const GRIM_TITLES = new Set(['Suicide', 'Murder', 'Homicide', 'Rape', 'Genocide', 'The Holocaust', 'Sexual assault', 'Child sexual abuse', 'Death'])

const BROAD_PATTERN = /^\d+s?( BC)?$|^\d+(st|nd|rd|th)[ -]century|^(January|February|March|April|May|June|July|August|September|October|November|December)( \d+)?$|^(List|Lists|Outline|Index|Timeline|History|Demographics|Economy|Culture) of |^\d{4} in |[a-zōū] (era|period|dynasty)$| Party( \((?!film|band|album|song)[^)]+\))$|^(Democratic|Republican|Labour|Conservative|Communist) Party|^United States (Department|Secretary) of |language$|^\w+ English$|\(disambiguation\)$/

export function isTooBroad(rawTitle) {
  const title = rawTitle.replace(/ \(country\)$/, '')
  return BROAD_TITLES.has(title) || GRIM_TITLES.has(title) || BROAD_PATTERN.test(title)
}

const PLACE_KIND = '(?:city|town|village|municipality|commune|capital|county|state|province|prefecture|region|district|borough|suburb|neighbou?rhood|country|island|territory|settlement|metropolis|conurbation|area)'
const PLACE_DESCRIPTION = new RegExp(`^(?:[\\w.,-]+ ){0,4}${PLACE_KIND}(?:$|,| (?:in|of|on|and|located|within)\\b)`, 'i')

/** Towns, regions and countries, judged by title or by Wikipedia's short description. */
export const isPlace = (title, description) =>
  PLACE_DESCRIPTION.test(description) || /^[^,(]+, \p{Lu}[\p{L} .]+$/u.test(title)
