import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { extractLinks } from '../src/wikitext.js'

const article = (title, text, aliases = [], description = '') => ({ title, aliases, description, text, links: extractLinks(text) })
const END = article('End', 'Nothing to see here.')

/** Judges a guess made at `here`, using article fixtures. */
function judge(here, articles, guess, meanings = {}, { end = END, otherMeanings = {}, sources = [] } = {}) {
  const pages = new Map([here, end, ...articles, ...sources].map((a) => [a.title, a]))
  const referee = createReferee({
    lookup: async (t) => (meanings[t] ? { title: meanings[t][0], isExact: false, meanings: meanings[t] } : { title: t, isExact: true }),
    otherMeanings: async (t) => otherMeanings[t] ?? [],
    sharedSources: async () => sources,
    fetchPages: async (titles) => titles.filter((t) => pages.has(t)).map((t) => pages.get(t)),
    describe: async (titles) => new Map(titles.map((t) => [t, { title: t, image: '', description: '', views: 100 }])),
  })
  return referee(createGame({ title: here.title }, { title: end.title }), guess)
}
const proofOf = ({ kind, stop }) => (stop ? `${stop.leg.before}[${stop.leg.label}]${stop.leg.after}` : kind)

const COMMUNISM = article('Communism', 'Communism is an ideology. Supporters of communism want common ownership. Critics of communism disagree, and communism has many branches.', ['Communist', 'Communists'])
const PARROT = article('Parrot', 'Parrots are birds. A parrot can talk. Wild parrots eat seeds, and a pet parrot eats fruit.')
const NAPOLEON = article('Napoleon', 'Napoleon was an emperor.', ['Napoleon Bonaparte'])

test('a name counts without a link, but only as a whole word', async () => {
  const starbucks = article('Starbucks', 'Starbucks sells coffee.')
  assert.equal(proofOf(await judge(article('Ada', 'She moved. She opened a Starbucks there.'), [starbucks], 'Starbucks')), 'She opened a [Starbucks] there.')
  assert.equal((await judge(article('Ada', 'She moved to Starbucksville.'), [starbucks], 'Starbucks')).kind, 'miss')
  const her = article('Her (film)', "''Her'' is a film about a man and his phone. ''Her'' won awards.")
  assert.equal((await judge(article('Ada', 'She left with her sister. Her bag was red.'), [her], 'Her (film)')).kind, 'miss')
})

test('an ordinary word counts in lower case', async () => {
  const war = article('Vietnam War', 'It began in 1955. The aim was to stop the spread of communism in Asia. It ended in 1975.')
  assert.equal(proofOf(await judge(war, [COMMUNISM], 'Communism')), 'The aim was to stop the spread of [communism] in Asia.')
})

test('other names and plurals count too', async () => {
  const war = article('Vietnam War', 'Communist forces won.')
  assert.equal(proofOf(await judge(war, [COMMUNISM], 'Communism')), '[Communist] forces won.')
  const piracy = article('Piracy', 'Some pirates kept parrots aboard.')
  assert.equal(proofOf(await judge(piracy, [PARROT], 'Parrot')), 'Some pirates kept [parrots] aboard.')
})

test('only real plurals count', async () => {
  const win = article('Win', 'A win is a victory. To win is nice. A big win helps. They win.')
  const potato = article('Potato', 'A potato is a tuber. We eat the potato. One potato, two potato.')
  assert.equal((await judge(article('Cellar', 'It is full of fine wines.'), [win], 'Win')).kind, 'miss')
  assert.equal(proofOf(await judge(article('Soup', 'Add four potatoes.'), [potato], 'Potato')), 'Add four [potatoes].')
})

test('a full sentence makes a better proof than a note beside the text', async () => {
  const war = article('Vietnam War', '{{Main|Communism in Vietnam}}\nCommunist forces won.')
  assert.equal(proofOf(await judge(war, [COMMUNISM], 'Communism')), '[Communist] forces won.')
})

test('layout settings never end up in a proof', async () => {
  const table = article('Drinks', '{| class="wikitable"\n|- style="color:red"\n| align="center" | [[Napoleon]] brandy\n|}\nA list.')
  assert.equal(proofOf(await judge(table, [NAPOLEON], 'Napoleon')), '[Napoleon] brandy')
  const columns = article('Rulers', 'A list.\n== See also ==\n{{Div col|colwidth=30em}}\n* [[Napoleon]]\n{{Div col end}}')
  assert.equal(proofOf(await judge(columns, [NAPOLEON], 'Napoleon')), 'See also: [Napoleon]')
  const broken = article('Birth', '{{Infobox person|place=Paris<br />[[Napoleon]] Street}}\nA birth.')
  assert.equal(proofOf(await judge(broken, [NAPOLEON], 'Napoleon')), 'Place: Paris [Napoleon] Street')
})

test('the proof uses the word itself when it can', async () => {
  const war = article('Vietnam War', 'Anti-communist nations sent troops. They feared the spread of communism.')
  assert.equal(proofOf(await judge(war, [COMMUNISM], 'Communism')), 'They feared the spread of [communism].')
})

test('works named after ordinary words do not match those words', async () => {
  const friends = article('Friends', "''Friends'' is about six friends. ''Friends'' ran for years. The cast of ''Friends'' became friends. Fans loved ''Friends''.", [], 'American television sitcom')
  const cars = article('Cars (film)', "''Cars'' is a film about cars. ''Cars'' won awards. In ''Cars'', one of the cars gets lost. ''Cars'' has sequels.", [], '2006 film by Pixar')
  assert.equal((await judge(article('Ada', 'Her friends drove cars. Cars were rare.'), [friends], 'Friends')).kind, 'miss')
  assert.equal((await judge(article('Ada', 'Her friends drove cars. Cars were rare.'), [cars], 'Cars (film)')).kind, 'miss')
  assert.equal((await judge(article('Ada', 'Friends came to see her.'), [friends], 'Friends')).kind, 'miss')
  assert.equal((await judge(article('Ada', "She had a part in ''[[Friends]]''."), [friends], 'Friends')).kind, 'stop')
})

test('things Wikipedia capitalises in their own article still count in lower case elsewhere', async () => {
  const own = `${'The Moon orbits the Earth. '.repeat(20)}A moon is a satellite. Mars has a small moon. Pluto has a big moon.`
  const moon = article('Moon', own, [], 'Natural satellite orbiting Earth')
  const werewolf = article('Werewolf', 'It changes at the full moon.')
  assert.equal(proofOf(await judge(werewolf, [moon], 'Moon')), 'It changes at the full [moon].')
  const film = article('Moon', own, [], '2009 film by Duncan Jones')
  assert.equal((await judge(werewolf, [film], 'Moon')).kind, 'miss')
})

test('an everyday word can be another name for something else', async () => {
  const written = article('Atmosphere of Earth', 'The atmosphere of Earth is air. The atmosphere of Earth is thin. We call it air.', ['Air'])
  assert.equal((await judge(article('Bubble wrap', 'Its bubbles hold air. The air protects. Without air it is flat.'), [written], 'Atmosphere of Earth')).kind, 'stop')
  assert.equal((await judge(article('Sailor', 'He came up for air.'), [written], 'Atmosphere of Earth')).kind, 'miss')
})

test('words that turn up everywhere need more than a passing mention', async () => {
  const water = article('Water', 'Water is wet. Most water is salty, and fresh water is rare. We drink water.')
  assert.equal((await judge(article('Sailor', 'He fell in the water.'), [water], 'Water')).kind, 'miss')
  assert.equal((await judge(article('Tea', 'Heat the water. Cold water ruins it. Use soft water.'), [water], 'Water')).kind, 'stop')
})

test('a defining trait or a fact box can substantiate a common word once', async () => {
  const red = article('Red', 'Red is a color. Rubies are red. A red light signals stop.')
  const bird = article('Cardinal', 'The cardinal is a bright red songbird.')
  const box = article('Pennant', '{{Infobox flag|colour=red}}\nA tapered flag.')
  assert.equal(proofOf(await judge(bird, [red], 'Red')), 'The cardinal is a bright [red] songbird.')
  assert.equal(proofOf(await judge(red, [box], 'Pennant')), 'Colour: [red]')
  const aside = article('Cottage', 'The cottage is a house with a red chair.')
  assert.equal((await judge(aside, [red], 'Red')).kind, 'miss')
  assert.equal((await judge(article('Ink', 'Ink is never red.'), [red], 'Red')).kind, 'miss')
  const birdClass = article('Bird', 'Birds have feathers. A bird lays eggs. A bird has wings.')
  const owl = article('Owl', 'An owl is a type of bird.')
  assert.equal(proofOf(await judge(owl, [birdClass], 'Bird')), 'An owl is a type of [bird].')
})

test('a namesake character can supply evidence in either direction, but a different cast member cannot', async () => {
  const show = article('Orbit (TV series)', 'It follows [[Orbit (character)|Orbit]] and [[Nova (character)|Nova]].')
  const orbit = article('Orbit (character)', 'Orbit is a pilot who flies a [[glider]].')
  const nova = article('Nova (character)', 'Nova rides a [[bicycle]].')
  const glider = article('Glider', 'An aircraft.')
  const bike = article('Bicycle', 'A two-wheeler.')
  const call = await judge(glider, [show, orbit], show.title)
  assert.equal(call.stop.leg.article, orbit.title)
  assert.equal((await judge(show, [orbit, nova, bike], bike.title)).kind, 'miss')
})

test('the Shrek film can use evidence about its title character', async () => {
  const film = article('Shrek', 'The film stars [[Shrek (character)|Shrek]].')
  const character = article('Shrek (character)', 'Shrek is a fictional ogre character. He is a large, green-skinned ogre.')
  const green = article('Green', 'Green is a color. Light can be green. Leaves are green.')
  const fiction = article('Fiction', 'Fiction is invented. A work of fiction can be long. I read fiction.', ['Fictional'])
  const color = await judge(film, [character, green], 'Green')
  assert.equal(proofOf(color), 'He is a large, [green]-skinned ogre.')
  assert.equal(color.stop.leg.article, 'Shrek (character)')
  assert.equal(proofOf(await judge(film, [character, fiction], 'Fiction')), 'Shrek is a [fictional] ogre character.')
  assert.equal(proofOf(await judge(green, [character], 'Shrek (character)')), 'He is a large, [green]-skinned ogre.')
  assert.equal((await judge(film, [green], 'Green')).kind, 'miss')
  assert.equal((await judge(article('Ada', 'She wore green.'), [green], 'Green')).kind, 'miss')
})

test('saline water connects to both salt bridges and electrolysis', async () => {
  const water = article('Saline water', 'It contains dissolved salts.\n===Electrolysis===\nSome hydrogen is created by [[electrolysis]].')
  const bridge = article('Salt bridge', 'The bridge uses concentrated aqueous [[potassium chloride]] solution.')
  const electrolysis = article('Electrolysis', 'A reaction driven by electric current.')
  const battery = article('Electric battery', 'A voltaic pile uses [[saline water|salt water]].\n[[File:Cell.png|thumb|A voltaic cell with a [[salt bridge]].]]')
  const saltBridge = await judge(water, [bridge], 'Salt bridge', {}, { sources: [battery] })
  assert.equal(proofOf(saltBridge), 'A voltaic pile uses [salt water].')
  assert.equal(saltBridge.stop.leg.related.label, 'salt bridge')
  assert.equal(saltBridge.stop.leg.article, 'Electric battery')
  assert.equal(proofOf(await judge(water, [electrolysis], 'Electrolysis')), 'Some hydrogen is created by [electrolysis].')
})

test('a word that is usually a verb needs a real link', async () => {
  const lead = article('Lead', 'Lead is a metal. Pipes were made of lead. Old paint has lead in it. Is lead safe? No.')
  assert.equal((await judge(article('Ada', 'She would lead them. They lead the way. To lead is hard. Leads were cut.'), [lead], 'Lead')).kind, 'miss')
  assert.equal(proofOf(await judge(article('Paint', 'It once had [[lead]] in it.'), [lead], 'Lead')), 'It once had [lead] in it.')
})

test('captions, fact boxes, tables and "See also" count, and read well', async () => {
  const caption = article('Exile', '[[File:a.jpg|thumb|upright|Painting of [[Napoleon]] in exile on [[Saint Helena|the island]]]]\nBanishment.')
  assert.equal(proofOf(await judge(caption, [NAPOLEON], 'Napoleon')), 'Painting of [Napoleon] in exile on the island')
  const box = article('Joséphine', '{{Infobox royalty\n| name = Joséphine\n| known_for = \n| spouse = {{marriage|[[Napoleon Bonaparte|Napoleon]]|1796|1810}}\n}}\nAn empress.')
  assert.equal(proofOf(await judge(box, [NAPOLEON], 'Napoleon')), 'Spouse: [Napoleon]')
  const table = article('Hat', '{|\n! Style !! About\n|-\n| Bicorne || worn by [[Napoleon Bonaparte|the emperor]] in battle\n|}\nHeadwear.')
  assert.equal(proofOf(await judge(table, [NAPOLEON], 'Napoleon')), 'worn by [the emperor] in battle')
  const list = article('Brandy', 'A drink.\n== See also ==\n* [[Napoleon]], a kind of cognac\n== References ==\nNone.')
  assert.equal(proofOf(await judge(list, [NAPOLEON], 'Napoleon')), 'See also: [Napoleon], a kind of cognac')
  const plain = article('Linux', '{{Infobox OS\n| logo caption = Tux the parrot, its mascot\n}}\nSoftware.')
  assert.equal(proofOf(await judge(plain, [PARROT], 'Parrot')), 'Tux the [parrot], its mascot')
})

test('footnotes, file names and lists of sources prove nothing', async () => {
  const piracy = article('Piracy', `Pirates sailed.<ref>{{cite web|title=Why did pirates keep a parrot?}}</ref>
[[File:Pirate parrot.jpg|thumb|A flag]]
{{cite book|title=The parrot book}}
== References ==
* A book about a parrot
== External links ==
* [[Parrot]]`)
  assert.equal((await judge(piracy, [PARROT], 'Parrot')).kind, 'miss')
})

const TOAST = { Toast: ['Toast (salutation)', 'Toast (food)'] }
const TOASTS = [article('Toast (salutation)', 'A speech with a drink.'), article('Toast (food)', 'Browned bread. We eat toast. Burnt toast is bad toast.')]

test('a word with several meanings becomes the one that fits', async () => {
  const call = await judge(article('Avocado', 'It is often mashed on toast.'), TOASTS, 'Toast', TOAST)
  assert.deepEqual([call.kind, call.stop?.title], ['stop', 'Toast (food)'])
})

test('when no meaning fits, it asks about the main one', async () => {
  const call = await judge(article('Moon', 'It orbits the Earth.'), TOASTS, 'Toast', TOAST)
  assert.deepEqual([call.kind, call.title], ['unsure', 'Toast (salutation)'])
})

test('an ambiguous film title favors a film that also connects to the destination', async () => {
  const film = article('Film', 'Moving pictures are an art form.')
  const oldMovie = article('The Gladiator (1938 film)', 'It is a fantasy comedy [[film]].')
  const romanMovie = article('Gladiator (2000 film)', 'It is a [[film]] set in the [[Roman Empire]].')
  const fighter = article('Gladiator', 'A fighter in an arena.')
  const rome = article('Roman Empire', 'It governed much of Europe.')
  const others = Array.from({ length: 7 }, (_, i) => article(`Other meaning ${i}`, 'Nothing connected.'))
  const pages = [fighter, oldMovie, ...others, romanMovie]
  const titles = pages.map(({ title }) => title)
  const call = await judge(film, pages, 'The Gladiator', { 'The Gladiator': titles }, { end: rome })
  assert.deepEqual([call.kind, call.stop?.title, call.arrival?.label], ['stop', romanMovie.title, 'Roman Empire'])
  const suggestion = await judge(film, pages, 'Gladiator', {}, { end: rome, otherMeanings: { Gladiator: titles } })
  assert.deepEqual(suggestion, { kind: 'unsure', title: romanMovie.title })
  assert.equal((await judge(oldMovie, [rome], 'Roman Empire', {}, { end: rome })).kind, 'miss')
})

test('the Colosseum connects to Roman gladiators through a link in either direction', async () => {
  const colosseum = article('Colosseum', 'It hosted [[gladiatorial]] contests.')
  const gladiator = article('Gladiator', 'Gladiators fought in the [[Colosseum]].', ['Gladiatorial', 'Gladiators'])
  assert.equal((await judge(colosseum, [gladiator], 'Gladiator')).kind, 'stop')
  assert.equal((await judge(gladiator, [colosseum], 'Colosseum')).kind, 'stop')
})

test('a third article can supply proof when both subjects are linked in a sentence', async () => {
  const peanut = article('Peanut butter', 'A spread made of ground peanuts.')
  const jelly = article('Fruit preserves', 'Preserved fruit.', ['Jelly'])
  const unrelated = article('Lunch', 'She brought [[peanut butter]]. He brought [[jelly]].\n* [[Peanut butter]] and [[Jelly]]\nThey packed [[peanut butter]], [[jelly]], and [[carrots]].')
  const recipe = article('Peanut butter and jelly sandwich', 'This sandwich combines [[peanut butter]] with [[jelly]].')
  assert.equal((await judge(peanut, [jelly], jelly.title, {}, { sources: [unrelated] })).kind, 'miss')
  const call = await judge(peanut, [jelly], jelly.title, {}, { sources: [unrelated, recipe] })
  assert.equal(proofOf(call), 'This sandwich combines [peanut butter with jelly].')
  assert.equal(call.stop.leg.article, recipe.title)
})

test('a defining trait can finish a line automatically or when the destination is typed', async () => {
  const start = article('Nest', 'A [[cardinal]] builds a nest.')
  const bird = article('Cardinal', 'The cardinal is a bright red songbird.')
  const end = article('Red', 'Red is a color. Rubies are red. A red light signals stop.')
  const auto = await judge(start, [bird], bird.title, {}, { end })
  const manual = await judge(bird, [], end.title, {}, { end })
  assert.equal(manual.kind, 'arrival')
  assert.equal(auto.arrival.label, 'red')
  assert.deepEqual(auto.arrival, manual.arrival)
})

const history = (title, fact) => article(title, `An introduction.\n== History ==\n${fact}`)

test('one explicit birthplace fact supports automatic, typed and reverse finishes', async () => {
  const start = article('Bun', 'Buns are sold in [[Chinatown]].')
  const place = history('Chinatown', 'The martial arts actor [[Bruce Lee]] is well known as a person who was born in the [[Chinatown, San Francisco|Chinatown of San Francisco]].')
  const end = article('Bruce Lee', 'He was a martial artist.')
  const auto = await judge(start, [place], place.title, {}, { end })
  const typed = await judge(place, [], end.title, {}, { end })
  const reverse = await judge(end, [], place.title, {}, { end: place })
  assert.equal(typed.kind, 'arrival')
  assert.deepEqual(auto.arrival, typed.arrival)
  assert.deepEqual(reverse.arrival, typed.arrival)
  assert.equal(typed.arrival.label, 'Bruce Lee')
  assert.match(typed.arrival.after, /born in the Chinatown of San Francisco/)
})

test('direct facts work with either subject first, even without a hyperlink', async () => {
  const end = article('Ada Reed', 'An inventor.')
  for (const [name, fact] of [
    ['Oakfield', 'Ada Reed, who grew up in Oakfield, returned in 1992.'],
    ['Oakfield', 'Oakfield is the birthplace of Ada Reed.'],
    ['Beam Works', 'Ada Reed co-founded Beam Works in 1992.'],
    ['Beam Works', 'Beam Works was founded by Ada Reed.'],
    ['Solar Loom', 'Ada Reed invented the Solar Loom.'],
    ['Solar Loom', 'In 1992, Ada Reed designed the Solar Loom.'],
  ]) {
    const result = await judge(history(name, fact), [], end.title, {}, { end })
    assert.equal(result.kind, 'arrival', fact)
    assert.equal(result.arrival.label, end.title)
  }
})

test('a relationship must join the actual subjects in one affirmative statement', async () => {
  const end = article('Ada Reed', 'An inventor.')
  for (const fact of [
    "Ada Reed's brother was born in Oakfield.",
    'A friend of Ada Reed was born in Oakfield.',
    'Ada Reed was born in Oakfield Heights.',
    'Ada Reed was born in North Oakfield.',
    'Ada Reed was not born in Oakfield.',
    'Ada Reed visited Oakfield, where a poet was born.',
    'Ada Reed was born elsewhere. The family visited Oakfield.',
    'Ada Reed founded Oakfield Hospital.',
    '[[Ada Reed (artist)|Ada Reed]] was born in Oakfield.',
    '* Ada Reed was born in Oakfield.',
  ]) {
    const result = await judge(history('Oakfield', fact), [], end.title, {}, { end })
    assert.notEqual(result.kind, 'arrival', fact)
  }
})

test('only the linked subject of a direct infobox field can win from that field', async () => {
  const check = (text, title) => judge(article('Ada Reed', text), [], title, {}, { end: article(title, 'An article.') })
  const person = '{{Infobox person|birth_place = [[Oakfield]], [[Maine]]|caption = [[Ada City]]}}'
  const born = await check(person, 'Oakfield')
  assert.equal(born.kind, 'arrival')
  assert.equal(born.arrival.before, 'Birth place: ')
  assert.notEqual((await check(person, 'Maine')).kind, 'arrival')
  assert.notEqual((await check(person, 'Ada City')).kind, 'arrival')
  assert.notEqual((await check('{{Infobox person|birth_place = [[Oakfield Heights|Oakfield]]}}', 'Oakfield')).kind, 'arrival')
  assert.notEqual((await check('* Birth place: [[Oakfield]]', 'Oakfield')).kind, 'arrival')
  assert.notEqual((await check('== Other residents ==\n{{Infobox person|birth_place=[[Oakfield]]}}', 'Oakfield')).kind, 'arrival')
  const film = '{{Infobox film|director=[[Ada Finch]]}}'
  assert.equal((await check(film, 'Ada Finch')).kind, 'arrival')
})

test('a passing mention keeps the line open, even if the player then types the destination', async () => {
  const film = article('Shrek', 'The film stars [[Shrek (character)|Shrek]].')
  const character = article('Shrek (character)', 'Shrek is a large, green-skinned ogre.')
  const green = article('Green', 'Green is a color. Leaves are green. Light can be green.\n== Pigments ==\nGreen earth is a natural pigment used since the time of the [[Roman Empire]].')
  const end = article('Roman Empire', 'The Greens competed in chariot races. Fans cheered for the greens.')
  const auto = await judge(film, [character, green], green.title, {}, { end })
  assert.equal(auto.stop.leg.label, 'green')
  assert.equal(auto.arrival, null)
  const manual = await judge(green, [], end.title, {}, { end })
  assert.deepEqual(manual, { kind: 'refused', title: end.title, reason: 'weak' })
})

test('repetition, shared topics and an opening link cannot turn background into a finish', async () => {
  const common = '[[Painting]], [[Marble]], [[Sculpture]], [[Trade]], [[Pottery]] and [[Glass]].'
  const end = article('Silver Kingdom', 'Silver Kingdom was a state. ' + common)
  const start = article('Painting kit', 'A painting kit contains [[Ochre]].')
  for (const line of [
    'Ochre was used since the time of the [[Silver Kingdom]].',
    'During the [[Silver Kingdom]], shipping was interrupted.',
    'It broke the record previously held by [[Silver Kingdom]].',
    'Using the metaphor of [[Silver Kingdom]], the author describes a landscape.',
    'They traded clay, bread, milk, pearls, silver, [[Silver Kingdom]], tobacco and wool.',
  ]) {
    const stop = article('Ochre', line + ' ' + common + ' Since the days of Silver Kingdom, trade has grown.')
    const auto = await judge(start, [stop], stop.title, {}, { end })
    assert.equal(auto.stop.title, stop.title)
    assert.equal(auto.arrival, null, line)
    assert.equal((await judge(stop, [], end.title, {}, { end })).reason, 'weak', line)
  }
})

test('a direct explanation can beat an opening timestamp', async () => {
  const end = article('Silver Kingdom', 'Silver Kingdom was a state.')
  const city = article('Port City', 'During the [[Silver Kingdom]], it was rebuilt. Port City was the capital of the [[Silver Kingdom]].')
  const result = await judge(city, [], end.title, {}, { end })
  assert.match(result.arrival.before, /capital of/)
})

test('a full name must recur in separate sentences, beyond lists and incidental references', async () => {
  const end = article('Silver Lake', 'A small lake.')
  const aside = 'The silver mine closed. The lake dried up.\n== History ==\nThey visited [[Silver Lake]] and left Silver Lake the same day.'
  const list = '\n* Silver Lake\n* Silver Lake\n* Silver Lake'
  const check = (text) => judge(article('Village', text), [], end.title, {}, { end })
  assert.equal((await check(aside + list)).reason, 'weak')
  assert.equal((await check(aside + ' Silver Lake supplies the village with water.')).kind, 'arrival')
  assert.equal((await check('Visitors drove past Silver Lake.')).reason, 'weak')
  assert.equal((await check('The village overlooks Silver Lake. Silver Lake supplies water. Boats cross Silver Lake.')).kind, 'arrival')
})

test('repeating a longer linked name does not make each word a winning connection', async () => {
  const end = article('Green', 'Green is a color. Leaves are green. Light can be green.')
  const story = article('Story', 'The hero fights the [[Green Giant]]. The Green Giant escapes. The Green Giant returns.')
  assert.equal((await judge(story, [], end.title, {}, { end })).reason, 'weak')
})

test('a shared source alone can prove a stop but cannot complete a line', async () => {
  const start = article('Bakery', 'We use [[oats]].')
  const oats = article('Oats', 'A cereal grain.')
  const honey = article('Honey', 'Bees produce it.')
  const recipe = article('Granola', 'Mix [[oats]] with [[honey]].')
  const options = { end: honey, sources: [recipe] }
  const auto = await judge(start, [oats], 'Oats', {}, options)
  const manual = await judge(oats, [], 'Honey', {}, options)
  assert.equal(auto.kind, 'stop')
  assert.equal(auto.arrival, null)
  assert.equal(manual.reason, 'weak')
  const middle = await judge(oats, [honey], 'Honey', {}, { sources: [recipe] })
  assert.equal(middle.stop.leg.article, recipe.title)
})

test('a shared name needs supporting context in both passages', async () => {
  const bean = article('Coffee bean', 'A seed.')
  const grinder = article('Coffee grinder', 'A machine.')
  const match = article('Espresso', 'Espresso starts with a [[coffee bean]]. A [[coffee grinder]] prepares it for espresso.')
  const list = article('Buying groceries', 'A [[coffee bean]] is small. The [[coffee grinder]] is in the shop.')
  const call = await judge(bean, [grinder], grinder.title, {}, { sources: [match] })
  assert.equal(call.stop.leg.related.label, 'coffee grinder')
  assert.equal((await judge(bean, [grinder], grinder.title, {}, { sources: [list] })).kind, 'miss')
})

test('a missing article or a failed evidence search is retryable, never a lost life', async () => {
  const here = article('Guitar', 'A stringed instrument.')
  await assert.rejects(judge(here, [], 'Orchestra'), /Try again/)
  const target = article('Piano', 'A keyboard instrument.')
  const game = createGame(here, target)
  const source = article('Music', 'A [[guitar]] plays at the [[end]].')
  let searches = 0
  const referee = createReferee({
    lookup: async () => ({ title: END.title, isExact: true }),
    fetchPages: async () => [here, END, target],
    describe: async () => new Map([[END.title, {}]]),
    sharedSources: async () => {
      searches += 1
      if (searches === 1) throw new Error('Busy')
      return [source]
    },
  })
  await assert.rejects(referee(game, END.title), /Busy/)
  assert.equal((await referee(game, END.title)).kind, 'stop')
  assert.equal((await referee(game, END.title)).kind, 'stop')
  assert.equal(searches, 2)
})

test('an ambiguous word never becomes a page that does not exist, or one already on the line', async () => {
  const meanings = { Mercury: ['Mercury Blorp', 'Mercury (element)', 'Mercury (planet)'] }
  const element = article('Mercury (element)', 'A metal. We say mercury. Liquid mercury is heavy. Hot mercury is toxic.')
  const planet = article('Mercury (planet)', 'The planet is named after a god.', ['Mercury planet'])
  const start = article('Ada', 'She studied Mercury Blorp there. She sold mercury. She saw [[Mercury planet|the planet]].')
  assert.equal((await judge(start, [element, planet], 'Mercury', meanings)).stop?.title, 'Mercury (planet)')
  const fromPlanet = article('Mercury (planet)', 'Its name is also that of liquid mercury.')
  assert.equal((await judge(fromPlanet, [element], 'Mercury', meanings)).stop?.title, 'Mercury (element)')
})

test('two capitals are a name, two letters are not', async () => {
  const ai = article('Artificial intelligence', 'It is clever.', ['AI'])
  assert.equal(proofOf(await judge(article('Robot', 'It runs on AI now.'), [ai], 'Artificial intelligence')), 'It runs on [AI] now.')
  const ox = article('Ox', 'An ox is an animal. The ox pulls. An ox eats.')
  assert.equal((await judge(article('Robot', 'It has no ox.'), [ox], 'Ox')).kind, 'miss')
})

test('an animal cannot borrow a namesake character’s story', async () => {
  const bird = article('Robin', 'Popular culture includes [[Robin (character)|Robin]].', [], 'Species of bird')
  const hero = article('Robin (character)', 'Robin is a [[superhero]].')
  const goal = article('Superhero', 'A hero with special powers.')
  const start = article('Garden', 'The [[Robin]] nests here.')
  const call = await judge(start, [bird, hero], 'Robin', {}, { end: goal })
  assert.equal(call.stop.title, bird.title)
  assert.equal(call.arrival, null)
})

test('a link to a named work outranks the default meaning of its title', async () => {
  const writer = article('Writer', 'She wrote [[Honey (novel)|Honey]].')
  const novel = article('Honey (novel)', 'Her first novel.')
  const honey = article('Honey', 'Bees make honey. We eat honey.')
  const end = article('Bee', 'Bees make [[honey]].')
  const result = await judge(writer, [novel, honey], 'Honey', {}, { end })
  assert.equal(result.stop.title, novel.title)
  assert.equal(result.arrival, null)
  assert.equal((await judge(writer, [novel, honey], novel.title)).stop.title, novel.title)
})

test('an ambiguous adjective can point to a color even when the first meaning is a fruit', async () => {
  const bird = article('Jay', 'The jay is a small lime bird.')
  const fruit = article('Lime (fruit)', 'A lime is tart. This lime is green.')
  const color = article('Lime (color)', 'A lime hue. The lime color is bright.')
  const reply = await judge(bird, [fruit, color], 'Lime', { Lime: [fruit.title, color.title] })
  assert.equal(reply.stop.title, color.title)
})

test('a plural infobox field supports an ordinary material', async () => {
  const plate = article('Plate', '{{Infobox object|materials=Wood}}\nA plate.')
  const wood = article('Wood', 'Wood grows on trees. We use wood. A plank is wood.')
  assert.equal(proofOf(await judge(plate, [wood], 'Wood')), 'Materials: [Wood]')
})

test('small counts are distinct from dates and need evidence in the article', async () => {
  const insect = article('Insect', 'An insect has six legs.')
  const six = article('6', 'A number.', ['Six'])
  assert.equal(proofOf(await judge(insect, [six], '6')), 'An insect has [six] legs.')
  const year = await judge(insect, [], '1980')
  assert.equal(year.reason, 'date')
})

test('a shared explanation can connect two topics when only the first mentions have links', async () => {
  const glacier = article('Glacier', 'A slow mass of ice.')
  const valley = article('Valley', 'An area of low ground.')
  const source = article('Erosion', 'A [[glacier]] moves slowly. A [[valley]] lies below. The glacier carved a valley through the mountains.')
  const result = await judge(glacier, [valley], valley.title, {}, { sources: [source] })
  assert.equal(result.stop.leg.article, source.title)
  assert.equal(result.stop.leg.label, 'glacier carved a valley')
})

test('a category definition and member list can supply two pieces of evidence', async () => {
  const animal = article('Animal', 'A living organism.')
  const mole = article('Mole', 'A burrower.')
  const source = article('Mammal', 'A mammal is an animal. Examples include mice, moles and bats.')
  const call = await judge(mole, [animal], 'Animal', {}, { sources: [source] })
  assert.equal(call.stop.leg.label, 'animal')
  assert.equal(call.stop.leg.related.label, 'moles')
})

test('repeated background words alone cannot finish a round', async () => {
  const water = article('Water', 'Water is clear. Cold water freezes. We drink water.')
  const camp = article('Camp', 'A settlement. It has houses. People live there. They use water. They drink water. Their water is clean.')
  const start = article('Vacation', 'We visit the [[camp]].')
  assert.equal((await judge(start, [camp], 'Camp', {}, { end: water })).arrival, null)
})

test('a trait category needs matching prose and never wins by itself', async () => {
  const ice = article('Ice', 'Ice is cold. The ice melts. Thick ice floats.')
  const category = '[[Category:Characters with ice powers]]'
  const mage = article('Mage', 'An adventurer. The mage carries a staff. It is made of ice.\n' + category)
  const bare = article('Wizard', 'An adventurer.\n' + category)
  assert.equal((await judge(bare, [ice], 'Ice')).kind, 'miss')
  assert.equal((await judge(mage, [ice], 'Ice')).stop.leg.label, 'ice')
  assert.equal((await judge(mage, [], 'Ice', {}, { end: ice })).reason, 'weak')
})

test('a longer linked name cannot smuggle its modifier into either end of a shortcut', async () => {
  const mineral = article('Salt', 'Salt is a mineral. Cooks use salt. Salt is crystalline. Some salt dissolves.')
  const lake = article('Marsh', 'Marsh is made of [[Salt cedar|salt cedar]]. The salt cedar is common here.')
  const seed = article('Seed', 'A seed travels through the air. We grow [[Marsh]] by the house.')
  const wouldWin = article('Seasoning', 'A seasoning often contains [[Salt]].')
  assert.equal((await judge(seed, [lake], 'Marsh', {}, { end: mineral })).arrival, null)
  assert.notEqual((await judge(lake, [], 'Salt', {}, { end: mineral })).kind, 'arrival')
  assert.notEqual((await judge(lake, [mineral], 'Salt', {}, { end: wouldWin })).kind, 'stop')
  const real = article('Marsh', lake.text + ' Marsh is made of salt and soil.')
  const result = await judge(real, [], 'Salt', {}, { end: mineral })
  assert.equal(result.kind, 'arrival')
  assert.match(result.arrival.after, /and soil/)
})

test('a surname, an analogy, a record holder and a different linked plural cannot win a shortcut', async () => {
  const end = article('Exhibit', 'An exhibit features [[Rock (geology)]], [[Parrot]], [[Blue]] and [[Wind]].')
  const rock = article('Rock (geology)', 'A rock is stone. There are rock houses and stone tools.', ['Stone'])
  const blue = article('Blue', 'Blue is a color. The sky is blue. Many blue things reflect blue light.')
  const wind = article('Wind', 'Wind moves air. It was the wind. We heard wind.')
  for (const [line, subject] of [
    ['Officer Ada Stone sent a message. Ada Stone returned. Officer Stone left.', rock],
    ['The new record was previously held by [[Parrot]].', PARROT],
    ['Like a parrot, the critics repeated the same phrase.', PARROT],
    ['The group plays [[blues]]. They play blues and still study the blues.', blue],
    ['Its signature dessert is the [[Wind cake|wind cake]].', wind],
  ]) {
    const start = article('Festival', line)
    const attempt = await judge(start, [subject], subject.title, {}, { end })
    assert.notEqual(attempt.kind, 'stop', line)
    assert.notEqual((await judge(start, [], subject.title, {}, { end: subject })).kind, 'arrival', line)
  }
})

test('a real use after a personal name and an explicit link in a compound remain playable', async () => {
  const rock = article('Rock (geology)', 'A rock is stone. There are rock houses and stone tools.', ['Stone'])
  const here = article('Dock', 'Officer Ada Stone saw a stone near the boat. A stone fell. There was another stone.')
  assert.match(proofOf(await judge(here, [rock], rock.title)), /\[stone\]/)
  const boat = article('Boat', 'They built a [[Rock (geology)|stone]] pier.')
  assert.equal((await judge(boat, [rock], rock.title)).kind, 'stop')
})
