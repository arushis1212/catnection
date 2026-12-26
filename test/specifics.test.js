import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame } from '../src/game.js'
import { findMention, findStrongMention, namesOf } from '../src/mentions.js'
import { createReferee } from '../src/referee.js'
import { activityProof, classRule, definingUse, equipmentProof, eventProof, gameplayProof, habitatProof, productProof } from '../src/specifics.js'
import { scoreMove } from '../src/points.js'
import { clearerProof, uncertainSense } from '../src/relationships.js'
import { extractLinks, readArticle } from '../src/wikitext.js'

function page(title, text, description = '', aliases = []) {
  const brief = { title, description, aliases }
  const body = readArticle(text)
  const prose = body.sentences.join('\n')
  const fullText = [prose, ...body.notes].join('\n')
  return { ...brief, ...body, fullText, text, links: extractLinks(text), categories: [],
    ...namesOf(brief, prose), card: { views: 40 } }
}
const goal = page('Destination', 'A faraway place.')

test('a completed production technique can finish a film connection but a proposal cannot', async () => {
  const technique = page('Stop motion animation', 'A technique used by animators.')
  async function result(text) {
    const film = page('The Sculptor', 'A comedy. It was released in May. It features puppets. ' + text, '2008 animated film')
    const judge = createReferee({
      lookup: async title => ({ title, isExact: true }), sharedSources: async () => [],
      fetchPages: async titles => titles.map(title => [film, technique].find(p => p.title === title)),
    })
    return (await judge(createGame(technique, film), film.title)).kind
  }
  const twice = ' The film won an award for feature film stop motion animation.'
  assert.equal(await result('The studio hired a team to complete the final stop motion animation.' + twice), 'arrival')
  assert.notEqual(await result('They considered using stop motion animation.' + twice), 'arrival')
  assert.notEqual(await result('They failed to complete the final stop motion animation.' + twice), 'arrival')
})

test('objects and locations with explicit roles in gameplay count as stops, not automatic wins', async () => {
  const work = page('Treasure Lane', 'Items such as coins and paintings can be donated to the town museum. ' +
    'A curator works at the town museum.', 'Adventure video game')
  const art = page('Painting', 'A painting is an image. A painting may use oils.')
  const hall = page('Museum', 'A museum displays objects. A museum is a building.')
  for (const [object, label] of [[art, 'paintings'], [hall, 'museum']]) {
    assert.equal(gameplayProof(work, object).label, label)
    const judge = createReferee({
      lookup: async title => ({ title, isExact: true }), sharedSources: async () => [],
      fetchPages: async titles => titles.map(title => [work, object, goal].find(p => p.title === title)),
    })
    for (const [a, b] of [[work, object], [object, work]]) {
      assert.equal((await judge(createGame(a, goal), b.title)).kind, 'stop')
      assert.notEqual((await judge(createGame(a, b), b.title)).kind, 'arrival')
    }
  }
  const check = line => gameplayProof(page('Treasure Lane', line, 'Adventure video game'), art)
  assert.equal(check('Players can collect paintings in the gallery.').label, 'paintings')
  for (const line of ['Players cannot collect paintings.', 'Players can collect painting supplies.',
    'The artist showed paintings at a launch event.', 'Players can collect coins, unlike paintings.',
    'The exhibition includes paintings of the game.', 'Items such as paintings cannot be donated.']) {
    assert.equal(check(line), null)
  }
})

test('cite an independent explanation over a borrowed word or a bystander’s interests', () => {
  for (const [from, to, text, before, label, after, better] of [
    ['Rain', 'Plant', 'It powers [[Power station|power plants]].', 'It powers power ', 'plants', '.',
      'All plants need water from rain to survive.'],
    ['Berry', 'Plant', 'Listed in an index of local plants.', 'Listed in an index of local ', 'plants', '.',
      'Berry plants need water to grow.'],
    ['Fabric', 'Silk', 'Some call it silk-free cloth.', 'Some call it ', 'silk', '-free cloth.',
      'To make thread from silk, unwind the fibres.'],
    ['Store', 'Video game', 'A boy who likes computer games.', 'A boy who likes ', 'computer games', '.',
      'The store produced a video game about shopping.'],
  ]) {
    const source = page(from, text + ' ' + better)
    const proof = { article: from, before, label, after, isPassing: true }
    if (label === 'computer games') proof.cost = 4
    const result = clearerProof(source, page(to, 'A subject.'), proof)
    assert.equal(result.before + result.label + result.after, better)
    assert.equal(result.cost, proof.cost)
    assert.equal(result.isPassing, proof.isPassing)
  }
})

test('a material-free alternative cannot replace a valid materials quotation', () => {
  const cloth = page('Cloth', 'Cloth is a textile. It can be woven. Textures vary. ' +
    'Mills buy [[Cotton fibre|cotton fibre]]. Cloth is also known for cotton-free varieties.')
  const proof = { article: 'Cloth', before: 'Mills buy ', label: 'cotton', after: ' fibre.' }
  assert.deepEqual(clearerProof(cloth, page('Cotton', 'A fibre.'), proof), proof)
})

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

test('two links to the same tournament can establish participation, a comparison cannot', () => {
  const games = page('World Games', 'The [[Summer Games]] feature [[Archery at the Summer Games|archery]].')
  const sport = page('Archery', 'Archery was included in the [[Archery at the Summer Games|Summer Games]].')
  assert.equal(eventProof(games, sport).label, 'Summer Games')
  assert.equal(eventProof(games, page('Archery', 'Archery was never included in the [[Archery at the Summer Games|Summer Games]].')), null)
  assert.equal(eventProof(games, page('Archery', 'Archery was included in the [[Summer Games]].')), null)
})

test('habitat requires the animal as subject and a direct statement of where it lives', () => {
  const sea = page('Ocean', 'A body of water.')
  const animal = line => page('Whale', line, 'Marine mammal')
  assert.equal(habitatProof(animal('Whales live in oceans.'), sea).label, 'oceans')
  assert.equal(habitatProof(animal('Fish live in oceans.'), sea), null)
  assert.equal(habitatProof(animal('Whales once visited an ocean.'), sea), null)
  assert.equal(habitatProof(animal('Whales live in ocean parks.'), sea), null)
})

test('an equipment example needs the tool and field corroborated in their introductions', () => {
  const sport = page('Ice climbing', 'Ice climbing is a form of climbing. It requires equipment, including ropes for safety.', 'Climbing discipline')
  const rope = page('Rope', 'A common tool in [[Climbing|climbing]].')
  assert.equal(equipmentProof(sport, rope).related.label, 'climbing')
  assert.equal(equipmentProof(sport, page('Rope', 'A common tool.')), null)
  assert.equal(equipmentProof({ ...sport, sentences: [sport.sentences[0], 'Most teams own ropes for safety.'] }, rope), null)
})

test('a nested media type and a secondary infobox cannot define the main subject', () => {
  const song = page('Song', 'A song is sung. Another song follows.')
  const actor = page('An Artist', '{{Infobox person|module={{Listen|title={{big|Clip}}|type=song}}}}\nA painter.\n==Awards==\n{{Infobox event|type=song}}')
  assert.equal(findStrongMention(actor, song), null)
  assert.equal(findStrongMention(page('New Work', '{{Infobox work|type=song}}'), song).label, 'song')
})

test('repeated generic ingredients and homonyms alone cannot carry a connection', () => {
  const part = page('Component', 'A component has a role. Another component.')
  assert.equal(findStrongMention(page('Engine', 'An engine is made of components. Components wear out. Replace those components.'), part), null)
  const flower = page('Rose', 'A flowering shrub.', 'Plant genus')
  const tool = page('Compass rose', 'Many roses mark directions.', 'Map symbol')
  const proof = { before: 'Many ', label: 'roses', after: ' mark directions.' }
  assert.equal(uncertainSense(tool, flower, proof), true)
  assert.equal(uncertainSense(tool, flower, { ...proof, cost: 1 }), false)
  const subject = page('Astronomy', 'The study of the universe.', 'A science')
  const book = page('My Astronomy (novel)', 'My Astronomy is a novel. It was first published in May. It follows a young astronomer.', 'Novel')
  const title = { before: 'A draft was called ', label: 'Astronomy', after: '.' }
  assert.equal(uncertainSense(book, subject, title), false)
  assert.equal(clearerProof(book, subject, { ...title, article: book.title }).label, 'astronomer')
  assert.equal(uncertainSense({ ...book, sentences: book.sentences.slice(0, 2) }, subject, title), true)
})

test('when a category is explicit in the lead it can explain an already verified link', () => {
  const category = page('Book', 'Books include a title called Wave.')
  const title = page('Wave', 'Wave is a book by a sailor. The book was based on his voyages.')
  const proof = { article: 'Book', before: 'Books include a title called ', label: 'Wave', after: '.', cost: 2 }
  const revised = clearerProof(category, title, proof)
  assert.equal(revised.article, 'Wave')
  assert.equal(revised.before + revised.label + revised.after, title.text)
  assert.equal(revised.cost, proof.cost)
  assert.equal(clearerProof(category, title, null), null)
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

test('a team event needs a sport, a roster and matching evidence from the article', async () => {
  const team = page('Team sport', 'A competitive sport.')
  const event = (category, size) => page('Canoe racing',
    '{{Infobox sport\n| team = ' + size + '\n| category = ' + category + '\n}}\nA crew consists of 12 team members.')
  const play = async race => judge(race, team)(createGame(race, goal), team.title)
  const race = event('Paddle sport', 12)
  const result = await play(race)
  assert.equal(result.stop.leg.label, '12 team members')
  assert.ok(result.stop.points < 70)
  assert.notEqual((await play(event('Workplace', 12))).kind, 'stop')
  assert.notEqual((await play(event('Paddle sport', 6))).kind, 'stop')
  assert.notEqual((await judge(race, team)(createGame(race, team), team.title)).kind, 'arrival')
})

test('a compound name can be explained without claiming it contains an ingredient', async () => {
  const food = page('Orchard cream', 'Orchard [[cream]] is a spread. This contains no actual dairy cream. ' +
    'It contains no dairy cream and the term cream refers only to the texture.')
  const ingredient = page('Cream', 'Cream is a dairy product.')
  const check = judge(food, ingredient)
  const move = await check(createGame(ingredient, goal), food.title)
  assert.equal(move.stop.leg.relation, 'Namesake')
  assert.match(move.stop.leg.after, /refers only to the texture/)
  assert.ok(move.stop.points <= 25)
  assert.notEqual((await check(createGame(ingredient, food), food.title)).kind, 'arrival')
})

test('prefer a definition to an organization with the same capitalized word', () => {
  const subject = page('Dune fox', 'The dune fox (Vulpes) is a small wild fox. The Fox Research Group studied it.')
  const proof = { article: subject.title, before: 'The ', label: 'Fox', after: ' Research Group studied it.' }
  assert.match(clearerProof(subject, page('Fox', 'An animal.'), proof).before, /small wild/)
})
