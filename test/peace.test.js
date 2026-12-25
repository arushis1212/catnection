import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_LIVES, MAX_STOPS, addMiss, addStop, createGame, inPeace, scoreOf, shareText, takeBack } from '../src/game.js'
import { keepGoing, loadDaily, loadPeaceful, loadStats, saveDaily, savePeaceful } from '../src/store.js'

const leg = { article: 'A', before: '', label: 'x', after: '' }
const stop = (title, points = 50) => ({ title, points, image: '', leg })
const timed = (from = 'A', to = 'B') => createGame({ title: from }, { title: to })
const peaceful = (from, to) => inPeace(timed(from, to))
const grow = (game, count) => Array.from({ length: count }).reduce((g, _, i) => addStop(g, stop(`S${i}`)), game)
const lose = (game) => addMiss(addMiss(addMiss(game)))

function useStorage() {
  const kept = new Map()
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
}

test('a peaceful line grows for as long as it takes, and can still be won', () => {
  const long = grow(peaceful(), MAX_STOPS * 5)
  assert.equal(long.status, 'playing')
  const won = addStop(long, stop('Last', 50), leg)
  assert.deepEqual([won.status, won.stops.length, scoreOf(won)], ['won', MAX_STOPS * 5 + 1, 50])
})

test('wrong guesses cost nothing in peace', () => {
  const game = lose(lose(peaceful()))
  assert.deepEqual([game.status, game.lives], ['playing', MAX_LIVES])
})

test('taking photos down is free in peace, all the way back to the start', () => {
  const back = takeBack(takeBack(grow(peaceful(), 2)))
  assert.deepEqual([back.stops.length, back.lives, back.status], [0, MAX_LIVES, 'playing'])
  assert.equal(takeBack(back), back)
})

test('a lost game keeps going from the same line, with every kitten awake', () => {
  const lost = lose(grow(timed(), 2))
  const next = inPeace(lost)
  assert.deepEqual([next.status, next.lives, next.stops], ['playing', MAX_LIVES, lost.stops])
  assert.equal(lost.status, 'lost')
  assert.equal(addStop(inPeace(grow(timed(), MAX_STOPS)), stop('One more')).status, 'playing')
})

test('keeping going leaves the lost day and the streak as they were', () => {
  useStorage()
  const lost = lose(grow(timed(), 1))
  saveDaily(3, lost)
  savePeaceful(addStop(keepGoing(lost), stop('P'), leg))
  assert.equal(loadDaily(3).status, 'lost')
  assert.deepEqual(loadStats(), { streak: 0, lastWin: 0, best: 0 })
})

test('an unfinished peaceful line is still there after a reload, until it connects', () => {
  useStorage()
  const game = grow(peaceful('Cat', 'Moon'), 7)
  savePeaceful(game)
  assert.deepEqual(loadPeaceful('Cat', 'Moon'), game)
  assert.equal(loadPeaceful('Moon', 'Cat'), null)
  savePeaceful(addStop(game, stop('Last'), leg))
  assert.equal(loadPeaceful('Cat', 'Moon'), null)
})

test('keeping going carries on the line on screen, not an older one', () => {
  useStorage()
  savePeaceful(grow(peaceful(), 9))
  const lost = lose(addStop(timed(), stop('On screen')))
  assert.deepEqual(keepGoing(lost).stops, lost.stops)
  assert.deepEqual(loadPeaceful('A', 'B').stops, lost.stops)
})

test('keeping going a second time picks up where it was left, even if photos came down since', () => {
  useStorage()
  const lost = grow(timed(), MAX_STOPS)
  const further = addStop(takeBack(keepGoing(lost)), stop('Another way'))
  savePeaceful(further)
  assert.deepEqual(keepGoing(lost), further)
})

test('with nothing on screen yet, an unfinished line is picked up', () => {
  useStorage()
  const left = grow(peaceful(), 2)
  savePeaceful(left)
  assert.deepEqual(keepGoing(timed()), left)
})

test('lines with nothing on them never push out real ones', () => {
  useStorage()
  savePeaceful(grow(peaceful('Real'), 3))
  for (let i = 0; i < 40; i += 1) keepGoing(timed(`Empty ${i}`))
  assert.ok(loadPeaceful('Real', 'B') && loadPeaceful('Empty 39', 'B'))
})

test('peaceful lines do not overwrite each other, and only the latest few are kept', () => {
  useStorage()
  for (let i = 0; i < 40; i += 1) savePeaceful(grow(peaceful(`From ${i}`), 1))
  assert.ok(loadPeaceful('From 39', 'B') && loadPeaceful('From 38', 'B'))
  assert.equal(loadPeaceful('From 0', 'B'), null)
})

test('damaged peaceful lines are ignored', () => {
  for (const saved of ['{}', '"x"', '[null, {"from": 1}]', 'not json']) {
    globalThis.localStorage = { getItem: () => saved, setItem: () => {} }
    assert.equal(loadPeaceful('Nobody', 'Saved this'), null)
  }
})

test('keeping going works even where the browser blocks storage', () => {
  const refuse = () => { throw new Error('blocked') }
  globalThis.localStorage = { getItem: refuse, setItem: refuse }
  keepGoing(lose(grow(timed('Blocked', 'Storage'), 2)))
  assert.equal(loadPeaceful('Blocked', 'Storage').stops.length, 2)
})

test('keeping going works when the browser has run out of storage', () => {
  useStorage()
  savePeaceful(grow(peaceful('Full', 'Disk'), 1))
  const refuse = () => { throw new Error('full') }
  globalThis.localStorage = { ...globalThis.localStorage, setItem: refuse }
  keepGoing(lose(addStop(timed('Full', 'Disk'), stop('New'))))
  assert.equal(loadPeaceful('Full', 'Disk').stops[0].title, 'New')
})

test('sharing a peaceful game shows no kittens and gives no stops away', () => {
  const text = shareText(addStop(grow(peaceful(), 6), stop('Secret', 90), leg), 'Peace mode', 'https://x.test/')
  assert.ok(text.includes('Peace mode') && text.includes('8 degrees'))
  assert.ok(!text.includes('🐱') && !text.includes('Secret'))
})
