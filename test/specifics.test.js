import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame } from '../src/game.js'
import { findMention, namesOf } from '../src/mentions.js'
import { createReferee } from '../src/referee.js'
import { activityProof, classRule, definingUse, eventProof, productProof } from '../src/specifics.js'
import { scoreMove } from '../src/points.js'
import { clearerProof } from '../src/relationships.js'
import { extractLinks, readArticle } from '../src/wikitext.js'

function page(title, text, description = '', aliases = []) {
  const brief = { title, description, aliases }
  const body = readArticle(text)
  const fullText = body.sentences.join('\n')
  return { ...brief, ...body, fullText, text, links: extractLinks(text), categories: [],
    ...namesOf(brief, fullText), card: { views: 40 } }
}
const goal = page('Destination', 'A faraway place.')
function judge(...pages) {
  return createReferee({
    fetchPages: async titles => [...pages, goal].filter(p => titles.includes(p.title)),
    lookup: async title => ({ title, isExact: true }),
    sharedSources: async () => [],
    otherMeanings: async () => [],
  })
}

test('a genre is supported by repeated work, the profession and the right actor', async () => {
  const subject = page('Portrait painting', 'A visual art.')
  const person = (who, desc = 'A painter') => page('Clara de Silva',
    'Clara liked portraits. She studied portraits. ' + who + ' painted many portraits.', desc)
  const artist = person('De Silva')
  assert.equal(activityProof(artist, subject).label, 'portraits')
  const check = judge(artist, subject)
  assert.equal((await check(createGame(subject, artist), artist.title)).kind, 'arrival')
  assert.equal((await check(createGame(artist, subject), subject.title)).kind, 'arrival')
  assert.equal(activityProof(person('Her father'), subject), null)
  assert.equal(activityProof(person('De Silva', 'Film critic'), subject), null)
  assert.equal(activityProof(page('Ava Hall', 'Hall painted many portraits.', 'Painter'), subject), null)
  assert.equal(activityProof(person('De Silva never'), subject), null)
})

test('a training practice is attributed to the person, not a relative or co-star', () => {
  const sport = page('Swimming', 'An activity.')
  const bio = text => page('Morgan Smith', text, 'Athlete (1950–2007)')
  const activity = 'She used traditional [[swimming]] techniques to improve her stamina.'
  assert.equal(activityProof(bio('Smith trained for marathons. ' + activity), sport).label, 'swimming')
  assert.equal(activityProof(bio('Her sister competed. ' + activity), sport), null)
  assert.equal(activityProof(bio('Smith interviewed another athlete. ' + activity), sport), null)
  assert.equal(activityProof(bio('Smith never used [[swimming]] techniques to improve her stamina.'), sport), null)
  assert.equal(activityProof(bio('Smith attended a [[swimming]] competition.'), sport), null)
  assert.equal(activityProof(bio('Smith used [[swimming pool|swimming]] techniques to build stamina.'), sport), null)
})

test('a competition needs both an event link and dated participation', () => {
  const games = page('World Games', 'Events include [[Bowling at the World Games|bowling]].')
  const bowling = page('Bowling', 'Bowling was added to the World Games in 1990.')
  assert.equal(eventProof(games, bowling).label, 'World Games')
  assert.equal(eventProof(games, page('Bowling', 'Bowling was added to the World Games later.')), null)
  assert.equal(eventProof(games, page('Bowling', 'Hockey was added to the World Games in 1990.')), null)
  assert.equal(eventProof(page('World Games', 'Many sports.'), bowling), null)
})

test('a listed product class supports a shop stop but cannot finish or imply a specific retailer', async () => {
  const food = page('Haddock', 'A haddock sold as [[seafood]] is often frozen.')
  const market = { ...page('Supermarket', 'A shop.', 'Large grocery store'), notes: ['Seafood (fresh or frozen)'] }
  assert.equal(productProof(food, market).related.article, 'Supermarket')
  assert.equal(productProof(food, { ...market, title: 'Acme' }), null)
  assert.equal(productProof(food, { ...market, notes: ['Home electronics'] }), null)
  assert.equal(productProof(page('Haddock', 'A haddock not sold as [[seafood]].'), market), null)
  const goods = page('Trout', 'Trout are commercially important fish.', 'Commercially important fish')
  const store = page('Grocery store', 'The shop sells fresh produce, fish and meat.', 'A food store')
  assert.equal(productProof(goods, store).label, 'fish')
  assert.equal(productProof(goods, { ...store, sentences: ['Vendors protest the decline of fish.'] }), null)
  const check = judge(goods, store)
  const move = await check(createGame(goods, goal), store.title)
  assert.equal(move.kind, 'stop')
  assert.ok(move.stop.points < 70)
  assert.notEqual((await check(createGame(goods, store), store.title)).kind, 'arrival')
})

test('a purpose is corroborated by both the opening and short description', () => {
  const rain = page('Water', 'The water is cold. More water flows.')
  const barrel = page('Rain barrel', 'A rain barrel is a tank for collecting water.', 'Container for collecting water')
  assert.equal(definingUse(barrel, rain).label, 'water')
  assert.equal(definingUse({ ...barrel, description: 'Container' }, rain), null)
  assert.equal(definingUse({ ...barrel, sentences: ['A visitor is collecting water.'] }, rain), null)
})

test('a stated everyday alias counts in lowercase, a redirect alone does not', () => {
  const sample = page('Bellows', 'The air enters. More air is forced through the tube. The air escapes.')
  const gas = text => page('Atmosphere of Earth', text, 'Gas layer', ['Air'])
  assert.equal(findMention(sample, gas('A gas mixture commonly referred to as air.')).label, 'air')
  assert.equal(findMention(sample, gas('A gas layer.')), null)
})

test('a longer proper name and a company name do not lend unrelated articles their words', () => {
  const signal = page('Blue moon', 'An astronomical event.', '', ['Blue Moon'])
  const ship = page('Shipping', 'Vessels owned by the [[Blue Moon Line]] were sold.')
  assert.equal(findMention(ship, signal), null)
  const type = page('Flower market', 'A flower market sells plants. The flower market opens early.')
  const seller = page('Tulip', 'These are sold at [[Springfield flower market]].')
  assert.equal(findMention(seller, type).label, 'flower market')
  const berry = page('Berry', 'A berry has seeds. This berry is tart.')
  const brand = page('Berry Inc.', 'Berry Inc. is a retailer. Berry opened a store.', 'American company')
  assert.equal(findMention(brand, berry), null)
  const naming = page('Berry Inc.', 'Berry Inc. is a retailer. Profits made berry rich. Its name came from a berry farm.', 'American company')
  const proof = { article: naming.title, ...findMention(naming, berry) }
  assert.equal(clearerProof(naming, berry, proof).after, ' farm.')
})

test('a redirected verb is insufficient evidence for a familiar noun', () => {
  const trade = page('Transport', 'Transport is a service. People use transport. More transport.', '', ['Transporting'])
  assert.equal(findMention(page('Wind', 'The wind is transporting heat.'), trade), null)
  const use = page('Motor', 'Road transport. Sea transport. Rail transport.')
  assert.equal(findMention(use, trade).label, 'transport')
})

test('a rule requires both a defined subtype and the specific regulated object', async () => {
  const venue = page('Cinema', 'A cinema is a theater that shows films.', 'A movie theater')
  const food = page('Popcorn', 'Popcorn is a snack. In theaters, popcorn is allowed.')
  assert.equal(classRule(venue, food).related.article, venue.title)
  assert.equal(classRule({ ...venue, description: 'Building' }, food), null)
  assert.equal(classRule(venue, page('Popcorn', 'Popcorn is tasty. In theaters, photography is limited.')), null)
  const check = judge(food, venue)
  assert.equal((await check(createGame(food, goal), venue.title)).kind, 'stop')
  assert.notEqual((await check(createGame(food, venue), venue.title)).kind, 'arrival')
})

test('an ordinary reverse definition under a synonym cannot earn the highest tier', () => {
  const source = page('Transport', 'Transport includes road transport.')
  const next = page('Baggage', 'A traveler carries baggage in transit.')
  const proof = { article: next.title, before: 'A traveler carries baggage in ', label: 'transit', after: '.', cost: 1 }
  const result = scoreMove(source, next, proof, 20, null, goal, { cost: 1 })
  assert.ok(result.points < 70)
})

test('a descriptive link can show the exact subject already in the same sentence', () => {
  const field = page('Anatomy', 'Some skulls have an opening.')
  const skull = page('Skull', 'A skull protects the brain. A skull has openings.')
  const proof = { article: field.title, label: 'opening', before: 'Some skulls have an ', after: '.', cost: 5, isPassing: true }
  assert.equal(clearerProof(field, skull, proof).label, 'skulls')
})

test('an ungrounded homonym of the current title does not send someone into a retry loop', async () => {
  const current = page('Swing music', 'A kind of music.')
  const seats = page('Swing (seat)', 'A suspended seat.')
  const check = createReferee({
    fetchPages: async () => [current, seats, goal],
    lookup: async () => ({ title: seats.title, isExact: false, meanings: [seats.title, current.title] }),
  })
  const call = await check(createGame(current, goal), 'swing')
  assert.equal(call.kind, 'refused')
  assert.equal(call.reason, 'ambiguous')
})
