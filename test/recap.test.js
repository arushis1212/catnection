import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { checkSense, exactFact } from '../src/facts.js'
import { PAIRS, pairForDay } from '../src/daily.js'
import { examples } from '../src/examples.js'
import { alternative, compareLink, friendRoute } from '../src/recap.js'
import { bestMove, scoreOf, shareText } from '../src/game.js'
import { scoreMove } from '../src/points.js'
import { recentWins, recordWin } from '../src/store.js'

const page = title => ({ title, sentences: [], links: [] })
const game = {
  from: page('Kitten'), to: page('Pilot'), status: 'won', lives: 2,
  stops: [{ title: 'Morning', points: 40, reason: 'Familiar' }, { title: 'Dawn & dusk', points: 80, reason: 'Distinctive' }],
}

test('the line can be compared without importing a friend’s scores or spoiling a score share', () => {
  const url = new URL(compareLink(game, 'https://example.org'))
  assert.deepEqual(friendRoute(url.hash, game), ['Kitten', 'Morning', 'Dawn & dusk', 'Pilot'])
  assert.doesNotMatch(url.search, /Morning/)
  assert.doesNotMatch(shareText(game, 'Daily', url.origin), /Morning/)
  assert.equal(friendRoute(url.hash, { ...game, to: page('Astronaut') }), null)
  for (const hash of ['#route=%', '#route={}', '#route=["Kitten",42,"Pilot"]', '#route=' + 'a'.repeat(5001)]) {
    assert.equal(friendRoute(hash, game), null)
  }
  assert.equal(compareLink({ ...game, stops: Array(41).fill(page('A')) }, url.origin), null)
})

test('individual links use context, while a standout link lifts the final average', () => {
  const here = { ...page('Workshop'), sentences: ['It contains many drills.'] }
  const value = title => scoreMove(here, page(title), { cost: 1 }, 1000).points
  assert.ok(value('Autogyro') > value('Drill'))
  assert.equal(bestMove(game), game.stops[1])
  assert.equal(scoreOf(game), 71)
  assert.equal(scoreOf({ ...game, stops: game.stops.map(s => ({ ...s, points: 100 })) }), 100)
})

test('Wikidata requires exact identities, direct claims and the best non-deprecated rank', () => {
  const entity = (id, title) => ({ id, sitelinks: { enwiki: { title } } })
  const data = { Q1: entity('Q1', 'Opera'), Q2: entity('Q2', 'Composer') }
  const claim = (rank, id) => ({ rank, mainsnak: { snaktype: 'value', datavalue: { value: { id } } } })
  const claims = [claim('deprecated', 'Q2')]
  data.Q1.claims = { P86: claims }
  const find = () => exactFact(data, 'Composer', 'Opera')
  assert.equal(find(), null)
  claims.push(claim('normal', 'Q2'))
  assert.equal(find().wikidata, 'Q1#P86')
  assert.equal(exactFact(data, 'Composer', 'Opera (album)'), null)
  claims.push(claim('preferred', 'Q3'))
  assert.equal(find(), null)
})

test('local review is optional, never downloads, and releases its session', async () => {
  let destroyed = 0
  const model = { availability: async () => 'downloadable', create: async () => ({
    prompt: async () => 'MISMATCH', destroy: () => destroyed++,
  }) }
  const check = () => checkSense(game.from, game.to, { before: '', label: 'word', after: '' }, model)
  assert.equal(await check(), false)
  assert.equal(destroyed, 0)
  model.availability = async () => 'available'
  assert.equal(await check(), true)
  assert.equal(destroyed, 1)
  model.create = async () => { throw new Error('offline') }
  assert.equal(await check(), false)
})

test('only seven days of daily wins are kept, across gaps and a late tab', () => {
  const storage = new Map()
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (k, v) => storage.set(k, v) }
  for (const d of [1, 2, 4, 8, 8, 5]) recordWin(d, 63)
  assert.deepEqual(recentWins(8).map(w => w.day), [2, 4, 8])
  assert.deepEqual(recentWins(15), [])
})

test('every calendar day has a sample route and no duplicate pair in the rotation', () => {
  assert.ok(PAIRS.length >= 60)
  assert.equal(new Set(PAIRS.map(p => p.join('|'))).size, PAIRS.length)
  for (const [i, [from, to]] of PAIRS.entries()) {
    assert.deepEqual(pairForDay(i + 1), [from, to])
    const line = { from: page(from), to: page(to), stops: [] }
    const { route } = alternative(line)
    assert.ok(examples.includes(route))
    assert.equal(new Set(route).size, route.length)
  }
})

test('sample games label each intended move', async () => {
  const routes = JSON.parse(await readFile(new URL('../scripts/routes.json', import.meta.url)))
  assert.equal(routes.length, 23)
  assert.equal(routes.flatMap(r => r.steps).length, 109)
  for (const { steps, expected } of routes) {
    assert.match(expected, /^[KPARC]+$/)
    assert.equal(steps.length, expected.length)
  }
})
