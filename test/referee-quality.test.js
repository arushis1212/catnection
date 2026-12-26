import test from 'node:test'
import assert from 'node:assert/strict'
import { createReferee } from '../src/referee.js'
import { addStop, createGame } from '../src/game.js'
import { extractLinks } from '../src/wikitext.js'

const page = (title, text, aliases = [], description = '') => ({
  title, text, aliases, description, links: extractLinks(text), card: { views: 1000 },
})
const destination = page('Faraway', 'A destination.')
function referee(pages, overrides = {}) {
  return createReferee({
    lookup: async title => ({ title, isExact: true }),
    fetchPages: async titles => pages.filter(p => titles.includes(p.title)),
    sharedSources: async () => [],
    otherMeanings: async () => [],
    ...overrides,
  })
}

test('resuming a line restores the preceding article for the same score, in one batch', async () => {
  const start = page('Staircase', 'A staircase can be replaced by an [[elevator]].')
  const current = page('Elevator', 'Elevators use a [[cable]]. The machinery includes a [[winch]].')
  const next = page('Winch', 'A winch winds a [[cable]].')
  const pages = [start, current, next, destination]
  const judge = referee(pages)
  const game = createGame(start, destination)
  const resumed = addStop(game, (await judge(game, current.title)).stop)
  const warm = await judge(resumed, next.title)
  const batches = []
  const restored = referee(pages, { fetchPages: async titles => {
    batches.push(titles)
    return pages.filter(p => titles.includes(p.title))
  } })
  const cold = await restored(resumed, next.title)
  assert.equal(cold.kind, 'stop')
  assert.equal(cold.stop.points, warm.stop.points)
  assert.equal(cold.stop.reason, warm.stop.reason)
  assert.equal(batches.length, 1)
  assert.ok(batches[0].includes(start.title))
})

test('dates, section numbers and scores do not count as quantities', async () => {
  const eight = page('8', 'A number.', ['Eight', 'VIII'])
  for (const text of ['He died on 8 May 1931.', 'They met on March 8 and left.', 'Article 8 was adopted.',
    'The score was 3–8 after play.', 'She lived from 8 April to 9 May.', 'The figure was 0.8 metres high.',
    'Act VIII was added later.']) {
    const from = page('Example', text)
    const result = await referee([from, eight, destination])(createGame(from, destination), eight.title)
    assert.notEqual(result.kind, 'stop', text)
  }
  const source = page('Creature', 'The species was discovered on 8 May. It has eight legs.')
  const actual = await referee([source, eight, destination])(createGame(source, destination), eight.title)
  assert.equal(actual.stop.leg.label, 'eight')
})

test('a field definition must describe the subject, not a different example in the introduction', async () => {
  const music = page('Music', 'An art form.')
  const museum = page('Museum', 'The museum owns a piano. A piano is a musical instrument.')
  const reed = page('Reed pipe', 'A reed pipe (also called a reedpipe) is a woodwind musical instrument.')
  const judge = referee([museum, music, reed])
  assert.notEqual((await judge(createGame(museum, music), music.title)).kind, 'arrival')
  assert.equal((await judge(createGame(reed, music), music.title)).kind, 'arrival')
})

test('an adjective in an unrelated lead sentence cannot win the round', async () => {
  const red = page('Red', 'Red is a color. A rose is red. Paint can be red.')
  const gallery = page('Gallery', 'The gallery has ten rooms. A red chair stands by the window.')
  const judge = referee([gallery, red])
  assert.notEqual((await judge(createGame(gallery, red), red.title)).kind, 'arrival')
})

test('one shared incidental topic does not identify a qualified title', async () => {
  const pouch = page('Pouch (marsupial)', 'A pouch carries young. Some species have a pouch. See [[zoology]].', [], 'Animal feature')
  const pack = page('Backpack', 'The backpack includes a pouch for books about [[zoology]].')
  const result = await referee([pack, pouch, destination])(createGame(pack, destination), pouch.title)
  assert.notEqual(result.kind, 'stop')
})

test('a comparison to an unrelated property cannot provide an automatic win', async () => {
  const glass = page('Glass', 'Glass is a material.')
  const fish = page('Silverfish', 'Its eyes are as smooth as [[glass]].')
  const source = page('Insects', 'Examples include [[silverfish]].')
  const judge = referee([source, fish, glass])
  const call = await judge(createGame(source, glass), fish.title)
  assert.equal(call.kind, 'stop')
  assert.equal(call.arrival, null)
  assert.equal((await judge(createGame(fish, glass), glass.title)).reason, 'weak')
})

test('appearance distinguishes a colour from the same word in a noun compound', async () => {
  const colour = page('Orange (colour)', 'Orange is a colour. The sky can be orange. The fruit is orange.', [], 'Colour')
  const fox = page('Fox', 'The fox is a wild animal with orange fur.')
  const juice = page('Juice', 'The juice is an orange juice blend.')
  const judge = referee([fox, juice, colour, destination])
  assert.equal((await judge(createGame(fox, destination), colour.title)).kind, 'stop')
  assert.notEqual((await judge(createGame(juice, destination), colour.title)).kind, 'stop')
})

test('a recurring source of inspiration can finish late in a biography', async () => {
  const subject = page('Robin Doe', 'Robin Doe was an author. She grew up by the coast. She went to school in May. ' +
    'Doe was inspired by the shape of a seashell. The seashell was a gift. A sketch of the seashell survives.')
  const idea = page('Seashell', 'A seashell is a shell. Each seashell has a shape.')
  const judge = referee([subject, idea])
  const result = await judge(createGame(idea, subject), subject.title)
  assert.match(result.arrival.before, /was inspired/)
  assert.equal(result.arrival.relation, 'Sustained discussion')
})

test('sustained discussion of construction can finish, a single material aside cannot', async () => {
  const material = page('Bronze', 'The alloy bronze has a long history. New bronze is shiny.')
  const intro = 'The gate was built in the park. Its designer was local. The park opened in June. '
  const construction = 'The doors were covered with bronze plates. Two bronze panels were engraved. ' +
    'Workers fitted bronze rivets. The bronze is dark. Visitors admire the bronze.'
  for (const [text, wins] of [[construction, true], ['The bench was covered with bronze plates.', false]]) {
    const gate = page('Gate', intro + text)
    const judge = referee([gate, material])
    const result = await judge(createGame(material, gate), gate.title)
    assert.equal(result.kind === 'arrival', wins)
  }
})

test('an ingredient of an ingredient and a separate linked compound do not finish', async () => {
  const sauce = page('Sauce', 'A sauce is made with a cream, made from milk.')
  const milk = page('Milk', 'Fresh milk is white. Most milk is liquid.')
  const jewel = page('Jewel', '{{Infobox object|materials=[[Sea glass|sea glass]]}}\nA jewel.')
  const glass = page('Glass', 'New glass is clear. Some glass is green.')
  for (const [a, b] of [[sauce, milk], [jewel, glass]]) {
    const judge = referee([a, b])
    assert.notEqual((await judge(createGame(a, b), b.title)).kind, 'arrival')
  }
})

test('a catch-all at the end of a list does not become a finish through repetition', async () => {
  const pencil = page('Pencil', 'A pencil can be useful. This pencil is short.')
  const pack = page('Backpack', 'A backpack holds crayons and other pencils. Spare pencils fit. A pencil can fit.')
  const tools = page('Tool', 'A tool is used for a task. A tool can be simple.')
  const shed = page('Shed', 'A shed can hold a rake and other [[tool]]s. Many tools fit. Tools are kept dry.')
  for (const [a, b] of [[shed, tools], [pack, pencil]]) {
    const call = await referee([a, b])(createGame(a, b), b.title)
    assert.notEqual(call.kind, 'arrival')
  }
})

test('a passing reference in a namesake prompts a choice instead of changing the line', async () => {
  const start = page('Guitar', 'A guitar is a musical instrument. A guitar has strings.')
  const planet = page('Mercury (planet)', 'A planet.')
  const band = page('Mercury (band)', 'A group. They once donated a guitar to a local school.')
  const judge = referee([start, planet, band, destination], {
    lookup: async () => ({ title: planet.title, isExact: false, meanings: [planet.title, band.title] }),
  })
  const game = createGame(start, destination)
  const result = await judge(game, 'Mercury')
  assert.equal(result.kind, 'choose')
  assert.deepEqual(result.choices.map(c => c.title), [planet.title, band.title])
  assert.equal(game.stops.length, 0)
  assert.equal(game.lives, 3)
})

test('a role in a definition and sustained discussion can support an intermediate choice only', async () => {
  const start = page('Newspaper', 'A newspaper employs a journalist. A journalist writes reports. The journalist interviews people.')
  const field = page('Journalism', 'Journalism is the work of a [[journalist]].', [], 'Work done by a journalist')
  const episode = page('Press (TV series)', 'A drama. A newspaper on the filming set caught fire.', [], 'Television series')
  const other = page('Press (machine)', 'An industrial machine.')
  const judge = referee([start, field, episode, other, destination], {
    lookup: async () => ({ title: field.title, isExact: false, meanings: [field.title, other.title, episode.title] }),
  })
  const game = createGame(start, destination)
  const choice = await judge(game, 'Press')
  assert.equal(choice.kind, 'choose')
  assert.deepEqual(choice.choices.map(c => c.title), [field.title, other.title])
  const result = await judge(game, field.title, { confirmed: true })
  assert.equal(result.stop.leg.related.article, field.title)
  assert.equal(result.stop.leg.label, 'journalist')
  assert.equal((await judge(game, episode.title)).kind, 'refused')
  assert.notEqual((await judge(createGame(start, field), field.title)).kind, 'arrival')
})

test('a linked subtype must identify its actual class and cite both articles', async () => {
  const subject = page('House', 'The walls are made of [[Red brick|brick]].')
  const brick = page('Brick', 'A brick is hard. The brick can break.')
  for (const [text, valid] of [['Red brick is a kind of stone that looks like [[brick]].', false],
    ['Red brick is a fired [[brick]].', true]]) {
    const type = page('Red brick', text)
    const judge = referee([subject, brick, type, destination])
    const result = await judge(createGame(subject, destination), brick.title)
    assert.equal(result.kind === 'stop', valid)
    if (valid) assert.equal(result.stop.leg.related.article, type.title)
  }
})

test('a loose comparison in a third article cannot make its examples members of a class', async () => {
  const pet = page('Ferret', 'A mammal.')
  const food = page('Seaweed', 'A marine plant.')
  const example = page('Creature', 'A creature is related to a ferret. Examples of its food include seaweed.')
  const judge = referee([pet, food, destination], { sharedSources: async () => [example] })
  assert.notEqual((await judge(createGame(pet, destination), food.title)).kind, 'stop')
})
