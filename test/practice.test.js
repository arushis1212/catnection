import test from 'node:test'
import assert from 'node:assert/strict'
import { PAIRS, PRACTICE_PAIRS, pairForDay } from '../src/daily.js'
import { practice } from '../src/practice.js'
import { examples } from '../src/examples.js'
import { randomPair } from '../src/store.js'
import { MAX_STOPS } from '../src/game.js'
import { isTooBroad } from '../src/broad.js'
import { alternative } from '../src/recap.js'

const key = 'catnection:practice'
const first = () => 0
const last = () => 1 - Number.EPSILON
const size = PRACTICE_PAIRS.length
const pairKey = pair => [...pair].sort().join('|')

test('each daily week mixes shorter and longer playable routes without repeating a subject', () => {
  assert.deepEqual(PAIRS.slice(0, 4), [
    ['John F. Kennedy', 'Matcha'], ['Shrek', 'Roman Empire'],
    ['Taylor Swift', 'Black hole'], ['Crocs', 'Napoleon'],
  ])
  const lengths = PAIRS.map(([from, to]) => {
    const valid = examples.filter(r => r[0] === from && r.at(-1) === to &&
      new Set(r).size === r.length && !r.slice(1, -1).some(isTooBroad))
    const shortest = Math.min(...valid.map(r => r.length - 2))
    assert.ok(shortest >= 1 && shortest <= MAX_STOPS, from + ' to ' + to)
    return shortest
  })
  for (const [i, length] of lengths.entries()) {
    const week = Array.from({ length: 7 }, (_, offset) => pairForDay(i + offset + 1))
    assert.equal(new Set(week.flat()).size, 14, 'repeat in week starting ' + (i + 1))
    const next = lengths[(i + 1) % lengths.length]
    assert.ok(length > 2 || next > 2, 'two short rounds at ' + (i + 1))
    assert.ok(length < 4 || next < 4, 'two long rounds at ' + (i + 1))
  }
})

function storage(t, seed) {
  const data = new Map(seed ? [[key, seed]] : [])
  globalThis.localStorage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
  t.after(() => { delete globalThis.localStorage })
  return data
}

test('practice uses distinct route endpoints and leaves daily games out in both directions', () => {
  const calendar = new Set(PAIRS.map(pairKey))
  assert.ok(size > 1)
  assert.equal(new Set(PRACTICE_PAIRS.map(pairKey)).size, size)
  for (const pair of PRACTICE_PAIRS) {
    assert.ok(!calendar.has(pairKey(pair)))
    assert.ok(practice.some(route => route[0] === pair[0] && route.at(-1) === pair[1]))
  }
  assert.deepEqual(pairForDay(PAIRS.length + 1), PAIRS[0])
})

test('all random pairs have a sprint-length example without a repeat or a banned stop', () => {
  assert.ok(size >= 60)
  for (const [from, to] of PRACTICE_PAIRS) {
    const { route } = alternative({ from: { title: from }, to: { title: to }, stops: [] })
    assert.ok(route.length >= 3 && route.length <= MAX_STOPS + 2)
    assert.equal(new Set(route).size, route.length)
    assert.deepEqual(route.slice(1, -1).filter(isTooBroad), [])
  }
})

test('exhaust the deck before repeating, including after reloading the game', async t => {
  const data = storage(t)
  const opener = randomPair(first)
  const reloaded = await import('../src/store.js?reload')
  const rotation = [opener, ...Array.from({ length: size - 1 }, () => reloaded.randomPair(first))]
  assert.deepEqual(rotation, PRACTICE_PAIRS)
  assert.deepEqual([...data.keys()], [key])
  assert.deepEqual(JSON.parse(data.get(key)), rotation.map((_, i) => i))
  const next = Array.from({ length: size }, () => randomPair(last))
  assert.notDeepEqual(next[0], rotation.at(-1))
  assert.equal(new Set(next.map(pairKey)).size, size)
  assert.equal(JSON.parse(data.get(key)).length, size)
})

test('each unseen pair occupies an equal interval of the random draw', t => {
  const data = storage(t)
  const remaining = PRACTICE_PAIRS.slice(1)
  for (const [i, pair] of remaining.entries()) {
    data.set(key, '[0]')
    assert.deepEqual(randomPair(() => (i + 0.5) / remaining.length), pair)
  }
})

test('invalid entries and obsolete identifiers never become games or survive the next draw', t => {
  const data = storage(t, JSON.stringify([0, 0, '1', -1, 1.5, size, null, {}, 'old guess']))
  assert.deepEqual(randomPair(first), PRACTICE_PAIRS[1])
  assert.equal(data.get(key), '[0,1]')
  data.set(key, '{}')
  assert.deepEqual(randomPair(first), PRACTICE_PAIRS[0])
  data.set(key, 'broken')
  t.mock.method(console, 'warn', () => {})
  assert.deepEqual(randomPair(last), PRACTICE_PAIRS.at(-1))
})

test('blocked storage still gives a complete rotation within the tab', async t => {
  t.mock.method(console, 'warn', () => {})
  const blocked = () => { throw new Error('Storage blocked') }
  globalThis.localStorage = { getItem: blocked, setItem: blocked }
  t.after(() => { delete globalThis.localStorage })
  const privateTab = await import('../src/store.js?private')
  const rotation = Array.from({ length: size }, () => privateTab.randomPair(first))
  assert.deepEqual(rotation, PRACTICE_PAIRS)
  assert.notDeepEqual(privateTab.randomPair(last), rotation.at(-1))
})
