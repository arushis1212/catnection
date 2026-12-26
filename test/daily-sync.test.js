import test from 'node:test'
import assert from 'node:assert/strict'
import { addMiss, addStop, createGame, takeBack } from '../src/game.js'
import { dailyUpdate, loadDaily, saveDaily } from '../src/store.js'

const start = () => createGame({ title: 'Pond' }, { title: 'Sand' })
const leg = { article: 'Pond', label: 'water', before: '', after: '' }
const move = game => addStop(game, { title: 'Water', points: 47, leg })

test.beforeEach(() => {
  const data = new Map()
  globalThis.localStorage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  }
})

test('a second tab picks up a started sprint without resetting its rules', () => {
  const first = { ...start(), sprint: true }
  assert.equal(saveDaily(1, first, null), true)
  assert.equal(saveDaily(1, start(), null), false)
  assert.equal(dailyUpdate(1, 1, null), 'restore')
  assert.equal(dailyUpdate(1, 1, start()), 'restore')
  assert.equal(dailyUpdate(1, 1, first), 'stay')
  assert.deepEqual(loadDaily(1), first)
})

test('a stale timeout cannot erase a photo added elsewhere', () => {
  const first = start()
  saveDaily(1, first, null)
  const next = move(first)
  assert.equal(saveDaily(1, next, first), true)
  assert.equal(saveDaily(1, addMiss(first), first), false)
  assert.deepEqual(loadDaily(1), next)
  assert.equal(dailyUpdate(1, 1, first), 'restore')
  assert.equal(dailyUpdate(1, 1, next), 'stay')
})

test('moves arriving out of order cannot refund kittens or restore undone photos', () => {
  const first = start()
  const next = move(first)
  const undone = takeBack(next)
  saveDaily(2, first, null)
  saveDaily(2, next, first)
  assert.equal(saveDaily(2, undone, next), true)
  assert.equal(dailyUpdate(2, 2, first), 'restore')
  assert.equal(saveDaily(2, next, first), false)
  assert.equal(saveDaily(2, addMiss(next), next), false)
  assert.deepEqual(loadDaily(2), undone)
})

test('winning in one tab closes the same game in another, even with the same stops', () => {
  const playing = move(start())
  const won = { ...playing, status: 'won', arrival: leg }
  saveDaily(2, playing, null)
  assert.equal(saveDaily(2, won, playing), true)
  assert.equal(dailyUpdate(2, 2, playing), 'restore')
  assert.equal(dailyUpdate(2, 2, won), 'stay')
  assert.equal(saveDaily(2, addMiss(playing), playing), false)
})

test('midnight advances idle games, preserves active play and protects the next day', () => {
  const playing = move(start())
  saveDaily(3, playing, null)
  assert.equal(dailyUpdate(3, 4, null), 'advance')
  assert.equal(dailyUpdate(3, 4, { ...playing, status: 'won' }), 'advance')
  assert.equal(dailyUpdate(3, 4, { ...playing, status: 'lost' }), 'advance')
  assert.equal(dailyUpdate(3, 4, playing), 'finish')
  const todays = start()
  assert.equal(saveDaily(4, todays, null), true)
  assert.equal(saveDaily(3, addMiss(playing), playing), false)
  assert.deepEqual(loadDaily(4), todays)
})
