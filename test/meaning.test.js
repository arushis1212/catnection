import test from 'node:test'
import assert from 'node:assert/strict'
import { extractLinks } from '../src/wikitext.js'
import { buildGraph, findRoutes } from '../src/routes.js'
import { isPlace } from '../src/broad.js'
import { pickClosest } from '../src/search.js'

const costOf = (text, target) => extractLinks(text).find((l) => l.target === target).cost
const link = (target, cost) => ({ target, before: 'She met ', label: target, after: '', cost })
const page = (title, links, description = '') => ({ title, aliases: [], description, links })
const routes = (pages) => findRoutes(buildGraph(pages), 'A', 'B').map((r) => r.stops.join('>'))

test('a link in the introduction matters more than one further down', () => {
  const text = 'It is a powder made of [[tea]] leaves.\n== Trivia ==\nIt was once sold near a [[bridge]] in town.'
  assert.ok(costOf(text, 'Tea') < costOf(text, 'Bridge'))
})

test('a subject that keeps coming up matters more than a passing mention', () => {
  const text = 'Intro.\n== Life ==\nHe loved [[sailing]] boats a lot. He met a [[barber]] in the city.\nSailing shaped him. Sailing was all. More sailing.'
  assert.ok(costOf(text, 'Sailing') < costOf(text, 'Barber'))
})

test('links crowded into a list matter less than ones in a sentence', () => {
  const names = ['Oslo', 'Lima', 'Cairo', 'Perth', 'Quito', 'Osaka', 'Turin'].map((n) => `[[${n}]]`).join(', ')
  const text = `Intro.\n== Tour ==\nThey visited ${names} on the tour.\nThe idea came from a trip to [[Naples]] in spring.`
  assert.ok(costOf(text, 'Naples') < costOf(text, 'Cairo'))
})

test('a longer strong route beats a shorter flimsy one', () => {
  const pages = [
    page('A', [link('Weak', 6), link('P', 1)]), page('P', [link('Q', 1)]), page('B', [link('Weak', 6), link('Q', 1)]),
  ]
  assert.equal(routes(pages)[0], 'A>P>Q>B')
})

test('articles that mention each other are closer than one-way mentions', () => {
  const pages = [
    page('A', [link('Mutual', 3), link('Oneway', 3)]), page('Mutual', [link('A', 3)]),
    page('B', [link('Mutual', 3), link('Oneway', 3)]),
  ]
  assert.equal(routes(pages)[0], 'A>Mutual>B')
})

test('never hops from one place straight to another when there is a choice', () => {
  const pages = [
    page('A', [link('Boston', 1), link('P', 3)]), page('Boston', [link('Kyoto', 1)], 'Capital city of Massachusetts'),
    page('Kyoto', [], 'City in Japan'), page('P', [link('Q', 3)]), page('B', [link('Kyoto', 1), link('Q', 3)]),
  ]
  assert.deepEqual(routes(pages), ['A>P>Q>B'])
})

test('recognises places from their description', () => {
  for (const d of ['City in Japan', 'Capital city of Massachusetts', 'U.S. state', 'Country in Europe', 'Town in Kent, England']) assert.ok(isPlace('X', d), d)
  for (const d of ['American coffee company', 'Baseball team in Boston', 'City planner']) assert.ok(!isPlace('X', d), d)
  assert.ok(isPlace('Quincy, Massachusetts', ''))
})

test('flimsy extra routes are left off when a strong one exists', () => {
  const pages = [page('A', [link('P', 1), link('Weak', 7)]), page('B', [link('P', 1), link('Weak', 7)])]
  assert.deepEqual(routes(pages), ['A>P>B'])
})

test('opens the closest neighbours first', () => {
  const links = [...Array.from({ length: 30 }, (_, i) => link(`far${i}`, 9)), link('near', 0.5)]
  assert.ok(pickClosest(links, 5).includes('near'))
})

test('eras, parties and religions are too broad to be stops', async () => {
  const { isTooBroad } = await import('../src/broad.js')
  for (const t of ['Shōwa era', 'Muromachi period', 'Republican Party (United States)', 'Catholic Church', 'United States Department of the Treasury', 'Western Europe']) assert.ok(isTooBroad(t), t)
  for (const t of ['Periodic table', 'Boston Tea Party', 'Dunkin\' Donuts']) assert.ok(!isTooBroad(t), t)
})

test('a spin-off of an endpoint does not count as a stop', () => {
  const pages = [
    page('Shrek (film)', [link('Shrek (franchise)', 1), link('P', 3)]), page('B', [link('Shrek (franchise)', 1), link('P', 3)]),
  ]
  assert.deepEqual(findRoutes(buildGraph(pages), 'Shrek (film)', 'B').map((r) => r.stops[1]), ['P'])
})
