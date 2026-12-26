import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { extractLinks } from '../src/wikitext.js'

const page = (title, text, aliases = []) => ({ title, aliases, text, links: extractLinks(text), card: {} })
const destination = page('Destination', 'The goal.')

function play(start, guess, meanings, { primary, goal = destination } = {}) {
  const pages = [start, ...meanings, goal, ...(primary ? [primary] : [])]
  const names = meanings.map(p => p.title)
  const judge = createReferee({
    fetchPages: async titles => pages.filter(p => titles.includes(p.title)),
    lookup: async () => primary ? { title: primary.title, isExact: true } :
      { title: names[0], meanings: names, isExact: false },
    otherMeanings: async () => names,
    sharedSources: async () => [],
  })
  return judge(createGame(start, goal), guess)
}

test('a repeated physical output is stronger than an isolated ambiguous verb', async () => {
  const links = term => Array.from({ length: 15 }, (_, i) => '[[' + term + ' ' + i + ']]').join(' ')
  const primary = page('Sound', 'A sound propagates. The sound is audible. ' + links('Wave'))
  const goal = page('Receiver', 'It captures [[Sound]].')
  const attempt = extra => play(page('Chime', 'A chime is a percussion instrument. They sound the hours. ' +
    'These chimes produce sound from the inside. ' + extra + ' ' + links('Metal')), 'sound',
    [page('Sound (geography)', 'A geographical feature.')], { primary, goal })
  const result = await attempt('The striker produces a clear sound.')
  assert.equal(result.kind, 'stop')
  assert.match(result.stop.leg.before, /produce/)
  assert.notEqual((await attempt('It does not produce sound.')).kind, 'stop')
  assert.notEqual((await attempt('The striker produces no sound.')).kind, 'stop')
})

test('several qualified readings of the same noun need a choice before earning a move', async () => {
  const start = page('Sound', 'Sound travels in waves.')
  const human = page('Human echolocation', 'People use [[Sound]] for orientation.', ['Echolocation (human)'])
  const animal = page('Animal echolocation', 'Animals produce calls.', ['Echolocation (animal)'])
  const album = page('Echolocation (album)', 'A musical recording.')
  const result = await play(start, 'echolocation', [start, human, animal, album])
  assert.equal(result.kind, 'choose')
  assert.deepEqual(result.choices.map(c => c.title), [human.title, animal.title])
  const linked = page('Click', 'A signal for [[Animal echolocation|echolocation]].')
  assert.equal((await play(linked, 'echolocation', [human, animal])).stop.title, animal.title)
})

test('a process followed by a preposition differs from an adjective before another noun', async () => {
  const links = term => Array.from({ length: 15 }, (_, i) => '[[' + term + ' ' + i + ']]').join(' ')
  const primary = page('Freezing', 'A process of freezing liquids. Rapid freezing produces tiny crystals. ' + links('Topic'))
  const tryPhrase = phrase => play(page('Amphibian', phrase + ' ' + links('Species')),
    'freezing', [page('Freezing (novel)', 'A work of fiction.')], { primary })
  assert.equal((await tryPhrase('They are protected from freezing by glucose.')).kind, 'stop')
  assert.equal((await tryPhrase('They live in freezing weather.')).kind, 'refused')
  const freeze = text => play(page('Amphibian', text + ' ' + links('Species')),
    'freezing', [page('Freezing (novel)', 'A work of fiction.')],
    { primary, goal: page('Dessert', 'Dessert is made by [[Freezing]].') })
  const once = 'They are protected from freezing by glucose.'
  assert.equal((await freeze(once)).kind, 'refused')
  assert.equal((await freeze(once + ' ' + once)).kind, 'refused')
  assert.equal((await freeze(once + ' These frogs can withstand freezing during winter.')).kind, 'stop')
})

test('an explicitly linked subject may offer its short name from the definition', async () => {
  const start = page('Panel', 'It is made from [[Petroleum]] and crude oil.')
  const options = { primary: page('Oil', 'A liquid.') }
  const result = await play(start, 'Oil', [
    page('Petroleum', 'Petroleum, also known as crude oil or simply oil, is a natural resource.'),
  ], options)
  assert.equal(result.kind, 'unsure')
  assert.equal(result.title, 'Petroleum')
  const unrelated = await play(start, 'Oil', [
    page('Petroleum', 'It can be processed as fuel or simply oil.'),
  ], options)
  assert.notEqual(unrelated.title, 'Petroleum')
})

test('a repeated bare name cannot silently become a different article on the disambiguation page', async () => {
  for (const [word, current, distractor] of [
    ['Rock', 'Rock (geology)', 'Diamond'],
    ['Scale', 'Scale (music)', 'Interval'],
  ]) {
    const start = page(current, 'Examples include [[' + distractor + ']].')
    // The list also contains a redirect whose target links back to the
    // current subject. Neither connection gives the intended meaning.
    const redirect = page('Other subject', 'Includes [[' + current + ']].', [word + ' (other)'])
    const result = await play(start, word.toLowerCase(), [start, redirect, page(distractor, 'A [[Destination]].')])
    assert.equal(result.kind, 'refused')
    assert.equal(result.reason, 'ambiguous')
  }
})

test('a destination shortcut cannot win the ranking without the guessed name', async () => {
  const start = page('Craft', 'Materials include [[Thread]] and [[Floss (thread)|embroidery thread]].')
  const side = page('Thread', 'Directly linked to [[Destination]].')
  const floss = page('Floss (thread)', 'Useful material.')
  const r = await play(start, 'floss', [side, floss])
  assert.equal(r.stop.title, floss.title)
  assert.equal(r.arrival, null)
  const direct = await play(start, 'floss', [page('Floss (dance)', 'A dance.'), side], { goal: side })
  assert.equal(direct.kind, 'unsure')
})

test('a linked article in a disambiguation list is not automatically the guessed concept', async () => {
  for (const title of ['Toy', 'Town square', 'Square dance']) {
    const start = page('Puzzle', 'It mentions [[' + title + ']].')
    const side = page(title, 'Another article.')
    const result = await play(start, 'Square', [page('Square (shape)', 'A shape.'), side])
    assert.equal(result.kind, 'unsure')
    assert.equal(result.title, 'Square (shape)')
  }
})

test('keep an explicit alias when the official page has a different name', async () => {
  const start = page('Plate', 'It holds [[Fruit preserves]].')
  const spread = page('Fruit preserves', 'A sweet food.', ['Jelly (spread)'])
  const result = await play(start, 'Jelly', [page('Jelly (song)', 'A song.'), spread])
  assert.equal(result.stop.title, spread.title)
  const linked = await play(page('Plate', 'It holds [[Fruit preserves|jelly]].'), 'jelly', [
    page('Jelly (song)', 'A song.'), page('Fruit preserves', 'A sweet food.'),
  ])
  assert.equal(linked.stop.title, 'Fruit preserves')
})

test('a genuine namesake still works if the current article explicitly links to it', async () => {
  const start = page('Scale (music)', 'It is unrelated to a [[Scale (instrument)|scale]].')
  const device = page('Scale (instrument)', 'A device.')
  const result = await play(start, 'scale', [start, device])
  assert.equal(result.stop.title, device.title)
})

test('other meanings of a real article cannot suggest a disambiguation list tangent', async () => {
  const result = await play(page('Mineral', 'It includes [[Crystal]].'), 'Stone', [
    page('Crystal', 'A solid.'),
  ], { primary: page('Stone', 'A book.') })
  assert.equal(result.kind, 'miss')
  assert.equal(result.title, 'Stone')
})

test('a bare mention can expand to a linked phrase but not an unrelated named topic', async () => {
  // Longer articles with no shared links trigger the referee's second sense check.
  const links = name => Array.from({ length: 12 }, (_, i) => `[[${name} ${i}]]`).join(' ')
  const primary = page('Radio', 'Listeners turn on the radio to hear radio programs from local radio stations. ' + links('Source'))
  for (const [title, expected] of [['Radio broadcasting', 'Radio broadcasting'], ['News', 'Radio']]) {
    const start = page('Station', `Station is a radio service. It also features [[${title}]]. ` + links('Feature'))
    const result = await play(start, 'Radio', [page(title, 'A topic.')], { primary })
    assert.equal(result.stop.title, expected)
  }
})

test('a common name in a definition still counts when both articles use it', async () => {
  const drink = page('Milk tea', 'It contains [[Tapioca pearl]]s, sometimes called boba.')
  const topping = page('Tapioca pearl', 'These are commonly referred to as pearls or boba.')
  const result = await play(drink, 'boba', [drink, topping])
  assert.equal(result.stop.title, topping.title)
  const other = page('Hot tea', 'It contains [[Tapioca pearl]]s.')
  assert.notEqual((await play(other, 'boba', [drink, topping])).kind, 'stop')
})

test('ordinary plural nouns retain the singular sense', async () => {
  const result = await play(page('Robot', 'It has an [[Arm]].'), 'arms', [page('Arm', 'An arm.')])
  assert.equal(result.stop.title, 'Arm')
})
