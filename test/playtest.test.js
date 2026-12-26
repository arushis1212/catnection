import test from 'node:test'
import assert from 'node:assert/strict'
import { extractLinks } from '../src/wikitext.js'
import { replayGame, playtestWiki } from '../scripts/playtest.mjs'

function fixture(extra = {}) {
  const text = {
    Island: 'Mira was celebrated here. See also [[Mira (artist)|the painter]].',
    Mira: 'A star. Another meaning is [[Mira (artist)]].',
    'Mira (artist)': 'A painter known for [[Ceramic art]].',
    'Ceramic art': 'An art.',
    Hillside: 'A place full of [[Daffodil]] flowers.',
    Daffodil: 'A flower loved by [[Pollen bee]] workers.',
    'Pollen bee': 'An insect.',
  }
  return {
    resolve: async title => title,
    lookup: async title => ({ title, isExact: true }),
    fetchPages: async titles => titles.map(title => {
      const body = text[title] ?? 'Something else.'
      return { title, text: body, links: extractLinks(body), aliases: [], card: { views: 20 } }
    }),
    otherMeanings: async () => [],
    sharedSources: async () => [],
    ...extra,
  }
}

test('exact examples finish automatically without submitting a redundant last move', async () => {
  const route = ['Hillside', 'Daffodil', 'Pollen bee']
  const run = await replayGame(route, fixture())
  assert.equal(run.status, 'won')
  assert.equal(run.finish, 'auto')
  assert.deepEqual(run.route, route)
  assert.equal(run.turns.length, 1)
  assert.equal(run.exact, true)
  assert.ok(run.points > 0)
})

test('a victory by a shortcut or a differently resolved page is flagged separately', async () => {
  const shortcut = await replayGame(['Hillside', 'Daffodil', 'Unexpected', 'Pollen bee'], fixture())
  assert.equal(shortcut.status, 'won')
  assert.equal(shortcut.exact, false)
  assert.deepEqual(shortcut.mismatch, { index: 2, expected: 'Unexpected', actual: 'Pollen bee' })
  const alias = await replayGame(['Hillside', 'Narcissus', 'Pollen bee'], fixture({
    lookup: async () => ({ title: 'Daffodil', isExact: true }),
  }))
  assert.equal(alias.status, 'won')
  assert.deepEqual(alias.mismatch, { index: 1, expected: 'Narcissus', actual: 'Daffodil' })
})

test('alternative attempts apply misses and free retries at the same stop', async () => {
  const run = await replayGame({
    start: 'Hillside', goal: 'Pollen bee', steps: [['Hillside', 'France', 'Pavement', 'Daffodil', 'Unused']],
  }, fixture())
  assert.equal(run.status, 'won')
  assert.deepEqual(run.turns.map(t => t.kind), ['repeat', 'refused', 'miss', 'stop'])
  assert.ok(run.turns.every(t => t.here === 'Hillside'))
  assert.equal(run.freeRetries, 2)
  assert.equal(run.lives, 2)
})

test('aliases of a miss cost only one kitten at the same stop', async () => {
  const wiki = fixture({ lookup: async name => ({ title: name === 'Flora' ? 'Plants' : name, isExact: true }) })
  const run = await replayGame({
    start: 'Hillside', goal: 'Pollen bee', steps: [['Plants', 'Flora', 'Pavement', 'Daffodil']],
  }, wiki)
  assert.deepEqual(run.turns.map(t => t.kind), ['miss', 'refused', 'miss', 'stop'])
  assert.equal(run.turns[1].reason, 'tried')
  assert.equal(run.status, 'won')
  assert.equal(run.lives, 1)
})

test('give up once all ideas for a step fail, never forcing the next article', async () => {
  const run = await replayGame({ start: 'Hillside', goal: 'Pollen bee', steps: ['Pavement', 'Daffodil'] }, fixture())
  assert.equal(run.status, 'abandoned')
  assert.deepEqual(run.route, ['Hillside'])
  assert.equal(run.lives, 2)
  const lost = await replayGame({
    start: 'Hillside', goal: 'Pollen bee', steps: [['Pavement', 'Jungle', 'Violet', 'Daffodil']],
  }, fixture())
  assert.equal(lost.status, 'lost')
  assert.equal(lost.lives, 0)
  assert.equal(lost.turns.length, 3)
})

test('only select a specified meaning shown by the referee, never the first by default', async () => {
  const base = { start: 'Island', goal: 'Ceramic art' }
  for (const step of ['Mira', { guess: 'Mira', choice: 'Daffodil' }]) {
    const run = await replayGame({ ...base, steps: [step] }, fixture())
    assert.equal(run.status, 'abandoned')
    assert.equal(run.turns[0].kind, 'choose')
    assert.equal(run.turns.length, 1)
    assert.equal(run.lives, 3)
  }
  const selected = await replayGame({ ...base, steps: [{ guess: 'Mira', choice: 'Mira (artist)' }] }, fixture())
  assert.equal(selected.status, 'won')
  assert.deepEqual(selected.route, ['Island', 'Mira (artist)', 'Ceramic art'])
  assert.equal(selected.freeRetries, 1)
})

test('distinguish a direct finish from a service failure without charging for the failure', async () => {
  const run = await replayGame(['Hillside', 'Daffodil'], fixture())
  assert.equal(run.status, 'won')
  assert.equal(run.finish, 'typed')
  const error = await replayGame(['Hillside', 'Daffodil'], fixture({
    lookup: async () => { throw new Error('Offline') },
  }))
  assert.equal(error.status, 'error')
  assert.equal(error.error, 'Offline')
  assert.equal(error.lives, 3)
})

test('cache successful public queries and throttle across simultaneous requests', async () => {
  let calls = 0, pauses = 0
  const wiki = playtestWiki(async () => {
    calls++
    if (calls === 1) throw new Error('Offline')
    return Response.json({ query: { pages: [{ title: 'Hillside' }] } })
  }, async () => { pauses++ })
  await assert.rejects(wiki.resolve('Hillside'))
  await Promise.all([wiki.resolve('Hillside'), wiki.resolve('Hillside')])
  assert.equal(calls, 2)
  assert.equal(pauses, 2)
})

test('a spelling suggestion is a free retry and still requires an explicit choice', async () => {
  const wiki = fixture({
    lookup: async guess => guess === 'Dafo' ? { isExact: false, title: 'Daffodil' } : { title: guess, isExact: true },
  })
  const base = { start: 'Hillside', goal: 'Pollen bee' }
  const unsure = await replayGame({ ...base, steps: ['Dafo'] }, wiki)
  assert.equal(unsure.status, 'abandoned')
  assert.equal(unsure.turns[0].kind, 'unsure')
  assert.equal(unsure.lives, 3)
  const approved = await replayGame({ ...base, steps: [{ guess: 'Dafo', choice: 'Daffodil' }] }, wiki)
  assert.equal(approved.status, 'won')
  assert.equal(approved.freeRetries, 1)
})
