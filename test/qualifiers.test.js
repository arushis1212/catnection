import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { createWiki } from '../src/wiki.js'

const game = createGame({ title: 'Marble' }, { title: 'Rocket' })

function setup(direct, hits = []) {
  const queries = []
  const wiki = createWiki({ fetchFn: async url => {
    const params = new URL(url).searchParams
    queries.push(params)
    const pages = params.has('generator') ? hits : direct
    return { ok: true, json: async () => ({ query: { pages } }) }
  } })
  const judge = createReferee({
    ...wiki, factFor: null, dialogueFor: null, sharedSources: async () => [], otherMeanings: async () => [],
    fetchPages: async titles => titles.map(title => ({ title, aliases: [], links: [], text: 'An unrelated article.' })),
  })
  return { judge, queries }
}

for (const text of ['Titanic movie', 'titanic FILM']) {
  test(`${text} offers only films of that name when Wikipedia redirects to a list`, async () => {
    const { judge, queries } = setup([{ title: 'List of films about the Titanic' }], [
      { index: 3, title: 'Titanic (1953 film)' },
      { index: 2, title: 'Raise the Titanic (film)' },
      { index: 1, title: 'Titanic (1997 film)', description: '1997 film by James Cameron' },
      { index: 4, title: 'Titanic II (film)' },
      { index: 5, title: 'Titanic (miniseries)' },
      { index: 6, title: 'Titanic', description: 'Ocean liner' },
      { index: 7, title: 'Titanic (film)', pageprops: { disambiguation: '' } },
    ])
    assert.deepEqual(await judge(game, text), { kind: 'choose', choices: [
      { title: 'Titanic (1997 film)', description: '1997 film by James Cameron' },
      { title: 'Titanic (1953 film)', description: '' },
    ] })
    assert.equal(queries.length, 2)
    assert.ok(Number(queries[1].get('gsrlimit')) <= 12)
    assert.match(queries[1].get('gsrsearch'), /Titanic.*film/i)
  })
}

test('a single matching edition asks first, then needs real evidence even if it is the goal', async () => {
  const film = 'Dune (1984 film)'
  const direct = [{ title: 'Dune (franchise)' }]
  const { judge } = setup(direct, [{ title: 'Dune (2021 film)' }, { title: film }])
  const round = createGame(game.from, { title: film })
  assert.deepEqual(await judge(round, 'Dune 1984 movie'), { kind: 'unsure', title: film })
  direct[0] = { title: film }
  assert.equal((await judge(round, film, { confirmed: true })).kind, 'miss')
})

test('a media suffix can narrow a disambiguation or missing title without dropping the name', async () => {
  for (const [text, title, description] of [
    ['Dune book', 'Dune (novel)'],
    ['The Office tv show', 'The Office (British TV series)'],
    ['Hello song', 'Hello (Adele song)'],
    ['Toy Story movie', 'Toy Story', '1995 animated film by John Lasseter'],
    ['Star Wars 1977 movie', 'Star Wars (film)', '1977 film directed by George Lucas'],
  ]) {
    const { judge } = setup([{ title: text, pageprops: { disambiguation: '' } }], [
      { title: 'Other (film)' }, { title, description },
    ])
    assert.deepEqual(await judge(game, text), { kind: 'unsure', title })
  }
})

test('a specific redirect to a qualified article needs no additional search', async () => {
  const { judge, queries } = setup([{ title: 'Barbie (film)' }])
  assert.deepEqual(await judge(game, 'Barbie movie'), { kind: 'unsure', title: 'Barbie (film)' })
  assert.equal(queries.length, 1)
})

test('a genre redirect keeps the full phrase instead of searching for a work named after it', async () => {
  const { judge, queries } = setup([{ title: 'Action film' }], [{ title: 'Action (film)' }])
  assert.deepEqual(await judge(game, 'action movie'), { kind: 'miss', title: 'Action film', here: 'Marble' })
  assert.equal(queries.length, 1)
})

test('a redirect from a production technique to the noun is not a title search', async () => {
  const { judge, queries } = setup([{ title: 'Animation' }])
  assert.equal((await judge(game, 'animated film')).title, 'Animation')
  assert.equal(queries.length, 1)
})

test('offer at most three choices even for common names', async () => {
  const { judge } = setup([], ['A', 'B', 'C', 'D'].map(artist => ({ title: `Home (${artist} song)` })))
  const call = await judge(game, 'Home song')
  assert.equal(call.kind, 'choose')
  assert.equal(call.choices.length, 3)
})

test('wrong years, sequels and other media cannot substitute an unrelated title', async () => {
  const { judge } = setup([], [
    { title: 'Dune (1984 film)' }, { title: 'Dune (novel)' }, { title: 'Dune: Part Two' },
    { title: 'Dune' }, { title: 'Dune (1999 film)', missing: true },
  ])
  assert.deepEqual(await judge(game, 'Dune 1999 movie'), {
    kind: 'refused', title: 'Dune 1999 movie', reason: 'ambiguous',
  })
})

test('literal names and ordinary misses keep their existing lookup counts', async () => {
  for (const text of ['Scary Movie', 'The Last Song', 'A random guess']) {
    const { judge, queries } = setup([{ title: text }])
    assert.equal((await judge(game, text)).kind, 'miss')
    assert.equal(queries.length, 1)
  }
  const { judge, queries } = setup([], [{ title: 'Nearby result' }])
  assert.deepEqual(await judge(game, 'Unrecognized input'), { kind: 'unsure', title: 'Nearby result' })
  assert.equal(queries.length, 2)
})
