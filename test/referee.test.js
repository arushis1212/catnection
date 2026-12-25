import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { extractLinks } from '../src/wikitext.js'

const article = (title, text, aliases = [], description = '') => ({ title, aliases, description, text, links: extractLinks(text) })
const END = article('End', 'Nothing to see here.')

/** Judges a guess made at `here`, with real articles and no network. */
function judge(here, articles, guess, meanings = {}) {
  const pages = new Map([here, END, ...articles].map((a) => [a.title, a]))
  const referee = createReferee({
    lookup: async (t) => (meanings[t] ? { title: meanings[t][0], isExact: false, meanings: meanings[t] } : { title: t, isExact: true }),
    fetchPages: async (titles) => titles.filter((t) => pages.has(t)).map((t) => pages.get(t)),
    describe: async (titles) => new Map(titles.map((t) => [t, { title: t, image: '', description: '', views: 100 }])),
  })
  return referee(createGame({ title: here.title }, { title: 'End' }), guess)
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
