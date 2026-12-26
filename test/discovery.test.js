import test from 'node:test'
import assert from 'node:assert/strict'
import { PAIRS } from '../src/daily.js'
import { scoreMove } from '../src/points.js'
import { picks } from '../src/picks.js'
import { featured } from '../src/recap.js'
import { completions } from '../src/suggestions.js'
import { createWiki } from '../src/wiki.js'
import { createReferee } from '../src/referee.js'

const page = (title, topics = [], sentences = []) => ({
  title, aliases: [], sentences, links: topics.map(target => ({ target, label: target })),
})

test('all pairs have a sourced pick between two real stops and can recognize it', () => {
  assert.equal(picks.length, PAIRS.length)
  for (const [from, to] of PAIRS) {
    const game = { from: page(from), to: page(to), stops: [] }
    const pick = featured(game)
    assert.ok(pick, from + ' to ' + to)
    assert.ok(pick.fact && pick.source && pick.i > 0 && pick.i < pick.route.length - 1)
    assert.equal(pick.route[pick.i], pick.via)
    assert.equal(pick.found, false)
    assert.ok(featured({ ...game, stops: [page(pick.via)] }).found)
  }
  assert.equal(featured({ from: page('A'), to: page('B'), stops: [] }), null)
})

test('suggestions rank the relevant sense, exclude repeats and broad pages, and limit typos', () => {
  const links = [{ target: 'Mercury (element)', label: 'quicksilver' }, { target: 'Mercury (planet)', label: 'Mercury', isPassing: true }]
  assert.equal(completions('mercury', ['Mercury', 'Mercury Records'], links, [])[0], 'Mercury (element)')
  assert.deepEqual(completions('quikcsilver', [], links, []), [])
  assert.deepEqual(completions('quicksi', [], links, []), ['Mercury (element)'])
  assert.ok(completions('mrecury', [], links, []).includes('Mercury (element)'))
  assert.deepEqual(completions('ai', [], [{ target: 'Airline' }], []), [])
  assert.deepEqual(completions('ca', ['Canada', 'Car', 'Cat', 'Cat', 'Cactus', 'Carpet', 'Carrot'], [], ['Car']),
    ['Cat', 'Cactus', 'Carpet'])
  assert.deepEqual(completions('beyonce', ['Beyoncé'], [], []), ['Beyoncé'])
  assert.deepEqual(completions('fire', ['Tire'], [], []), [])
})

test('spelling help reuses the active article, and failure cannot block a guess', async () => {
  let calls = 0
  const judge = createReferee({ fetchPages: async () => {
    if (!calls++) throw new Error('offline')
    return [{ ...page('Orchard', ['Apple']), text: 'An [[apple]].' }]
  } })
  await judge.prepare('Orchard')
  assert.deepEqual(judge.linksFor('Orchard'), [])
  await judge.prepare('Orchard')
  await judge.prepare('Orchard')
  assert.equal(judge.linksFor('Orchard')[0].target, 'Apple')
  assert.equal(calls, 2)
})

test('a one-day news spike cannot wipe out the readership bonus', async () => {
  const wiki = createWiki({ fetchFn: async () => ({ ok: true, json: async () => ({
    query: { pages: [{ title: 'River', pageviews: { a: 50, b: 5000000, c: 60, d: null } }] },
  }) }) })
  assert.equal((await wiki.describe(['River'])).get('River').views, 60)
})

test('strong bridges outrank famous connections, passing details and repeated topics', () => {
  const src = page('Instrument')
  const repeated = page('Instrument', [], ['Intro.', 'Lead.', ...Array(5).fill('Travel by zeppelin.')])
  const topics = ['Thrust', 'Balloon', 'Propeller', 'Buoyancy']
  const next = page('Zeppelin', topics)
  const goal = page('Airship', topics)
  const score = (from, leg, end) => scoreMove(from, next, leg, 50, null, end)
  const high = score(src, { cost: 2 }, goal)
  assert.ok(high.points >= 90)
  assert.ok(high.points > score(src, { cost: 2 }, page('Envelope')).points)
  assert.ok(high.points > score(repeated, { cost: 2 }, goal).points)
  assert.ok(score(src, { cost: 6, isPassing: true }, goal).points <= 45)
  assert.ok(scoreMove(src, next, { cost: 1 }, 50000, null, goal).points < high.points)
  for (const move of [high, score(repeated, { cost: 2 }, goal), score(src, {}, goal)]) {
    assert.equal(move.breakdown.reduce((n, [, delta]) => n + delta, 0), move.points)
  }
})

test('an obscure article for an ordinary category does not earn a discovery or a pivot', () => {
  const category = page('Food')
  const item = page('Ingredient', [], ['An ingredient forms part of a mixture.', 'It can be a food item.'])
  const mat = page('Oil')
  const artwork = page('Oil painting')
  const goal = page('Destination')
  for (const [from, next] of [[category, item], [mat, artwork]]) {
    const result = scoreMove(from, next, { cost: 1 }, 20, null, goal, { cost: 1 })
    assert.ok(result.points < 70)
    assert.ok(result.breakdown.some(([label]) => label === 'Closely related topics'))
  }
  const named = page('Ada Rivera', [], ['Ada Rivera was a food historian.'])
  assert.ok(scoreMove(category, named, { cost: 1 }, 20, null, goal, { cost: 1 }).points >= 90)
  const aside = scoreMove(mat, page('Museum'), { article: 'Museum', label: 'oil' }, 20, null, goal, { cost: 1 })
  assert.ok(aside.points <= 45)
})

test('a profession corroborates a real instrument mention in a biography', () => {
  const artist = { ...page('Ada Rivera', [], ['Ada Rivera was a cellist.']), description: 'Canadian cellist' }
  const leg = { article: artist.title, label: 'cello' }
  const score = next => scoreMove(page('Cello'), next, leg, 20, null, page('Festival'), { cost: 2 }).points
  assert.ok(score(artist) >= 90)
  assert.ok(score({ ...artist, description: 'Concert organiser' }) <= 45)
})
