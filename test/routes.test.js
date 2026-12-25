import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph, findRoutes } from '../src/routes.js'
import { isTooBroad } from '../src/broad.js'
import { extractLinks } from '../src/wikitext.js'

const page = (title, ...targets) => ({
  title, aliases: [], links: targets.map((target) => ({ target, before: '', label: target, after: '' })),
})
const titles = (routes) => routes.map((r) => r.stops)

test('recognises pages that connect everything', () => {
  for (const t of ['Japan', '1963', '1960s', '20th century', 'November 22', 'List of teas', 'Europe', 'Georgia (country)']) assert.ok(isTooBroad(t), t)
  for (const t of ['Matcha', 'Zen', 'Starbucks']) assert.ok(!isTooBroad(t), t)
})

test('finds a direct connection in either direction', () => {
  assert.deepEqual(titles(findRoutes(buildGraph([page('A'), page('B', 'A')]), 'A', 'B')), [['A', 'B']])
})

test('finds a shared neighbour', () => {
  assert.deepEqual(titles(findRoutes(buildGraph([page('A', 'M'), page('B', 'M')]), 'A', 'B')), [['A', 'M', 'B']])
})

test('suggested routes allow an aside along the way but need stronger evidence to finish', () => {
  const aside = (title, target) => ({ ...page(title), links: extractLinks(`A subject.\n== History ==\nThey visited [[${target}]].`) })
  const pages = [page('A', 'B'), aside('B', 'C'), page('C', 'D')]
  const graph = buildGraph(pages)
  assert.deepEqual(titles(findRoutes(graph, 'B', 'C')), [])
  assert.deepEqual(titles(findRoutes(graph, 'A', 'C')), [])
  assert.deepEqual(titles(findRoutes(graph, 'A', 'D')), [['A', 'B', 'C', 'D']])
  const mutual = buildGraph([aside('B', 'C'), aside('C', 'B')])
  assert.deepEqual(titles(findRoutes(mutual, 'B', 'C')), [['B', 'C']])
})

test('finds three and four degree routes', () => {
  const three = buildGraph([page('A', 'P'), page('P', 'Q'), page('B', 'Q')])
  assert.deepEqual(titles(findRoutes(three, 'A', 'B')), [['A', 'P', 'Q', 'B']])
  const four = buildGraph([page('A', 'P'), page('P', 'M'), page('Q', 'M'), page('B', 'Q')])
  assert.deepEqual(titles(findRoutes(four, 'A', 'B')), [['A', 'P', 'M', 'Q', 'B']])
})

test('avoids broad pages unless nothing else connects', () => {
  const both = buildGraph([page('A', 'Japan', 'P'), page('P', 'Q'), page('B', 'Japan', 'Q')])
  assert.deepEqual(titles(findRoutes(both, 'A', 'B')), [['A', 'P', 'Q', 'B']])
  const only = buildGraph([page('A', 'Japan'), page('B', 'Japan')])
  assert.deepEqual(titles(findRoutes(only, 'A', 'B')), [['A', 'Japan', 'B']])
})

test('returns at most three routes that share no middle stop', () => {
  const g = buildGraph([page('A', 'M1', 'M2', 'M3', 'M4'), page('B', 'M1', 'M2', 'M3', 'M4')])
  const middles = findRoutes(g, 'A', 'B').flatMap((r) => r.stops.slice(1, -1))
  assert.equal(middles.length, 3)
  assert.equal(new Set(middles).size, 3)
})

test('merges redirect aliases into the real page', () => {
  const b = { ...page('B'), aliases: ['Bee'] }
  assert.deepEqual(titles(findRoutes(buildGraph([page('A', 'Bee'), b]), 'A', 'B')), [['A', 'B']])
})

test('each leg says which article the sentence came from', () => {
  const [route] = findRoutes(buildGraph([page('A', 'M'), page('B', 'M')]), 'A', 'B')
  assert.deepEqual(route.legs.map((l) => l.article), ['A', 'B'])
})

test('returns nothing when unconnected', () => {
  assert.deepEqual(findRoutes(buildGraph([page('A'), page('B')]), 'A', 'B'), [])
})

test('prefers named things over generic words', () => {
  const link = (target, label) => ({ target, before: 'She met ', label, after: '' })
  const a = { title: 'A', aliases: [], links: [link('Friction', 'friction'), link('Donnie Darko', 'Donnie Darko')] }
  const [first] = titles(findRoutes(buildGraph([a, page('B', 'Friction', 'Donnie Darko')]), 'A', 'B'))
  assert.deepEqual(first, ['A', 'Donnie Darko', 'B'])
})
