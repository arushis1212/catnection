import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, addStop } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { extractLinks } from '../src/wikitext.js'

const page = (title, text, aliases = [], description = '') =>
  ({ title, text, aliases, description, links: extractLinks(text), card: { views: 90 } })

function play(a, b, extra = {}, finish = false) {
  const end = finish ? b : page('Destination', 'Unrelated.')
  const judge = createReferee({
    fetchPages: async () => [a, b, end],
    lookup: async title => ({ title, isExact: true }),
    sharedSources: async () => [],
    otherMeanings: async () => [],
    ...extra,
  })
  return judge(createGame(a, end), b.title)
}

test('redirects, verb phrases and modifiers do not substitute for an explanation', async () => {
  for (const [text, title, alias] of [
    ['The hall physically contains a stage.', 'Physics', 'Physically'],
    ['Making up half its weight, the skin is heavy.', 'Cosmetics', 'Making up'],
    ['We were using boards.', 'Cutting board', 'Cutting boards'],
    ['The surviving horses returned.', 'Equestrianism', 'Riding horses'],
    ['The role was discussed publicly.', 'Public sphere', 'Publicly'],
  ]) {
    const r = await play(page('Source', text), page(title, 'A topic.', [alias]))
    assert.notEqual(r.kind, 'stop', title)
  }
})

test('a named fraction in the definition counts, including in reverse', async () => {
  for (const [n, word] of [['8', 'eighth'], ['16', 'sixteenth'], ['4', 'quarter']]) {
    const number = page(n, 'A number.')
    const item = page('Rhythmic unit', 'It lasts one ' + word + ' the duration of a whole beat.')
    assert.equal((await play(number, item)).kind, 'stop')
    assert.equal((await play(item, number, {}, true)).kind, 'arrival')
    assert.notEqual((await play(number, page('Book', 'It was the ' + word + ' edition.'))).kind, 'stop')
  }
})

test('the same company selling two items does not connect them', async () => {
  const source = page('Merchant', 'Profits from [[apples]] helped fund sales of [[bicycles]].')
  assert.notEqual((await play(page('Apples', 'Fruit.'), page('Bicycles', 'Vehicles.'), {
    sharedSources: async () => [source],
  })).kind, 'stop')
})

test('prefer a real role over a timestamp and preserve the source', async () => {
  const a = page('Aster', 'Aster has been unchanged since the time of [[Mira Reed]]. Aster is best known for its role as the home of Mira Reed.')
  const result = await play(a, page('Mira Reed', 'An author.'), {}, true)
  assert.match(result.arrival.before, /home of/)
  assert.equal(result.arrival.article, 'Aster')
})

test('a line can grow past ten photos, with a separate five-photo option', () => {
  const grow = game => Array.from({ length: 11 }).reduce((g, _, i) => addStop(g, { title: String(i) }), game)
  const game = createGame({ title: 'Here' }, { title: 'There' })
  assert.equal(grow(game).status, 'playing')
  assert.equal(grow({ ...game, sprint: true }).status, 'lost')
})

test('procedural directions need an independently supported sense', async () => {
  const kit = page('Kit', 'The box contains assembly instructions.')
  const aliases = ['Operating instructions']
  assert.equal((await play(kit, page('Guide', 'An instruction manual explains a product.', aliases))).kind, 'stop')
  assert.notEqual((await play(kit, page('Machine code', 'Bits.', aliases))).kind, 'stop')
})

test('only a field in a definition supports a direct connection', async () => {
  const discipline = page('Music', 'An art.')
  assert.equal((await play(page('Bow', 'It is a musical instrument.'), discipline, {}, true)).kind, 'arrival')
  assert.notEqual((await play(page('Book', 'The cover showed a musical instrument.'), discipline, {}, true)).kind, 'arrival')
})

test('a failed fact check does not cost a kitten', async () => {
  const result = await play(page('Stone', 'A mineral.'), page('Wren', 'A bird.'), {
    factFor: async () => { throw new Error('timeout') },
  })
  assert.equal(result.reason, 'uncertain')
  assert.equal(result.kind, 'refused')
})

test('when a name has multiple supported meanings, let the player choose', async () => {
  const start = page('Island', 'Mira was celebrated here. See also [[Mira (artist)|the painter]].')
  const target = page('Mira', 'A star. Another meaning is [[Mira (artist)]].')
  const artist = page('Mira (artist)', 'A painter.')
  const end = page('Destination', 'Unrelated.')
  const judge = createReferee({
    fetchPages: async () => [start, target, artist, end],
    lookup: async title => ({ title, isExact: true }),
    sharedSources: async () => [],
  })
  const game = createGame(start, end)
  const choice = await judge(game, 'Mira')
  assert.equal(choice.kind, 'choose')
  assert.deepEqual(choice.choices.map(o => o.title), ['Mira', 'Mira (artist)'])
  assert.equal((await judge(game, artist.title, { confirmed: true })).stop.title, artist.title)
})

test('a defining count gets an explanation matching the evidence', async () => {
  const r = await play(page('Triangle', 'A triangle has three sides.'), page('3', 'A number.', ['Three']))
  assert.equal(r.stop.leg.relation, 'Count')
  assert.match(r.stop.reason, /number/)
})
