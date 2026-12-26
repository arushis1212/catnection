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

test('a signature trait is familiar even when only the title character mentions it', async () => {
  const film = { ...page('Milo', ['Milo (character)']), description: 'Animated film' }
  const hero = { ...page('Milo (character)'), text: 'Milo is a purple-skinned giant.' }
  const colour = { ...page('Purple'), text: 'Purple is a colour. Many plants are purple. Some grapes are purple.' }
  const end = page('Destination')
  const judge = createReferee({
    lookup: async title => ({ title, isExact: true }),
    fetchPages: async titles => [film, hero, colour, end].filter(a => titles.includes(a.title)).map(a => ({ ...a, card: { views: 5 } })),
    otherMeanings: async () => [],
  })
  const { stop, arrival } = await judge({ from: film, to: end, stops: [] }, colour.title)
  assert.equal(stop.leg.article, hero.title)
  assert.ok(stop.points <= 25, String(stop.points))
  assert.equal(arrival, null)
})

test('an alternate label in a definition gets the same treatment as a literal category', () => {
  const next = page('Wind instrument')
  const score = (label, after) => {
    const before = 'An oboe is a '
    const current = page('Oboe', [next.title], [before + label + after])
    return scoreMove(current, next, { article: current.title, before, label, after, cost: 1 }, 10)
  }
  const plain = score('wind instrument', '.')
  const linked = score('wind', ' musical instrument.')
  assert.equal(plain.points, linked.points)
  assert.ok(plain.points < 30)
})

test('an unexpected use can beat a rare category, even with high readership', () => {
  const part = page('Ceramic')
  const object = page('Spacecraft heat shield', ['Spaceflight', 'Insulation'])
  const detail = { article: object.title, before: 'These tiles are made of ', label: 'ceramic', after: '.', isPassing: true, cost: 4 }
  const game = (leg, views) => scoreMove(part, object, leg, views, null, page('Space station'), { cost: 2 })
  const frequent = game(detail, 50000)
  assert.ok(frequent.points >= 75)
  assert.ok(game(detail, 5).points - frequent.points <= 6)
  const coincidence = game({ ...detail, before: 'The new logo is similar to ', isMutual: true }, 5)
  assert.ok(coincidence.points <= 35)
  assert.equal(frequent.breakdown.reduce((sum, [, n]) => sum + n, 0), frequent.points)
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

test('a recurring detail of a work can earn a bridge even without a hyperlink', () => {
  const detail = page('Compass')
  const work = {
    ...page('The Crossing', [], ['An adventure novel.', 'It follows a sailor.',
      'She rescues the compass.', 'She navigates by compass.', 'The compass leads her home.']),
    description: 'Adventure novel',
  }
  const leg = { article: work.title, label: 'compass' }
  const score = (next, proof = leg) => scoreMove(detail, next, proof, 100, null, page('Havana'), { cost: 1 })
  const result = score(work)
  assert.ok(result.points >= 90)
  assert.equal(result.breakdown.reduce((sum, [, value]) => sum + value, 0), result.points)
  const repeated = [...work.sentences.slice(0, 2), ...Array(4).fill('She rescues the compass.')]
  assert.ok(score({ ...work, sentences: repeated }).points <= 45)
  assert.ok(score({ ...work, description: 'A port city' }).points <= 45)
  assert.ok(score({ ...work, description: 'Canadian film actor' }).points <= 45)
  assert.ok(score(work, { ...leg, article: 'Library' }).points <= 45)
})

test('a reciprocal aside between common nouns and a rare subtype do not earn discovery bonuses', () => {
  const store = page('Market', [], ['A market sells produce.'])
  const crop = page('Winter pear', [], ['Winter pear is a variety of pear.', 'It is sold at the market.'])
  const shopper = page('Shopper', [], ['A shopper visits stores.'])
  const score = (next, proof) => scoreMove(store, next, proof, 10, null, page('Ocean'), { cost: 1 })
  for (const result of [
    score(crop, { article: crop.title, label: 'market' }),
    score(shopper, { article: store.title, label: 'shopper', cost: 3, isPassing: true, isMutual: true }),
  ]) {
    assert.ok(result.points < 70)
    assert.ok(result.breakdown.some(([label]) => label === 'Closely related topics'))
  }
})

test('a qualifier on a common name and a geographic shortcut do not earn a pivot bonus', () => {
  const from = page('Wave', ['Energy'], ['A wave transfers energy.'])
  const next = page('Sound wave', ['Energy'], ['A sound wave carries a disturbance.'])
  const place = { ...page('Highlands'), description: 'Mountainous subregion of the north' }
  const score = target => scoreMove(from, target, { article: target.title, cost: 1 }, 500,
    page('River'), page('Music'), { cost: 1 })
  for (const target of [place, next]) {
    assert.ok(score(target).points < 60)
    assert.ok(!score(target).breakdown.some(([label]) => /goal|Change of subject/.test(label)))
  }
  assert.ok(score({ ...place, description: 'Concert venue in the city' }).points >= 70)
})
