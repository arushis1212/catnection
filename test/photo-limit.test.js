import test from 'node:test'
import assert from 'node:assert/strict'
import { PAIRS, PRACTICE_PAIRS, challengeFor, routesFor } from '../src/daily.js'
import { addMiss, addStop, createGame, inPeace, isGame, photosLeft, shareText, takeBack } from '../src/game.js'
import { canNudge } from '../src/nudge.js'
import { createReferee } from '../src/referee.js'

const shot = title => ({ title, points: 35, reason: 'A link', leg: { label: title } })
const fresh = () => createGame({ title: 'Start' }, { title: 'End' })
const last = () => addStop(addStop({ ...fresh(), photoLimit: 3 }, shot('A')), shot('B'))

test('all scheduled pairs have bounded challenges and unknown pairs get four photos', () => {
  for (const pool of [PAIRS, PRACTICE_PAIRS]) {
    assert.deepEqual(new Set(pool.map(pair => challengeFor(...pair).photoLimit)), new Set([2, 3, 4, 5]))
  }
  assert.deepEqual(challengeFor('New start', 'New destination'), { photoLimit: 4 })
})

test('a blocked shortcut always leaves a sample within the limit and keeps both endpoints playable', () => {
  let count = 0
  for (const pair of [...PAIRS, ...PRACTICE_PAIRS]) {
    const { photoLimit, offLimits } = challengeFor(...pair)
    if (!offLimits) continue
    ++count
    assert.ok(!pair.includes(offLimits))
    assert.ok(routesFor(...pair).some(r => !r.includes(offLimits) && r.length - 2 <= photoLimit))
  }
  assert.ok(count >= 4)
})

test('a shortcut under a redirect is free to retry and remains available in peace', async () => {
  const game = { ...fresh(), photoLimit: 3, offLimits: 'Vehicle' }
  const judge = createReferee({
    lookup: async () => ({ title: 'Vehicle', isExact: true }),
    fetchPages: async titles => titles.map(title => ({
      title, text: title === 'Start' ? 'Start is a [[Vehicle]].' : '', aliases: [], links: [], card: {},
    })),
  })
  assert.equal((await judge(game, 'Vehicles')).reason, 'shortcut')
  assert.equal((await judge(inPeace(game), 'Vehicles')).kind, 'stop')
  assert.match(shareText(game, 'Daily', 'https://example.org/'), /Vehicle/)
  assert.doesNotMatch(shareText(inPeace(game), 'Peace', 'https://example.org/'), /Vehicle/)
})

test('a final photo must reach both sides, with retakes as long as a kitten is awake', () => {
  const game = last()
  assert.equal(photosLeft(game), 1)
  const retry = addStop(game, shot('C'))
  assert.equal(retry.status, 'playing')
  assert.equal(retry.lives, 2)
  assert.deepEqual(retry.stops, game.stops)
  assert.equal(addStop(retry, shot('C')), retry)
  assert.equal(addMiss(retry, 'C'), retry)
  assert.equal(addStop(addMiss(retry, 'D'), shot('E')).status, 'lost')
  const win = addStop(retry, shot('D'), { label: 'finish' })
  assert.equal(win.status, 'won')
  assert.deepEqual([win.lives, photosLeft(win)], [2, 0])
  assert.match(shareText(win, 'Daily', 'https://example.org/'), /3 photos/)
  assert.equal(game.lives, 3)
  assert.equal(photosLeft(takeBack(retry)), 2)
})

test('sprints skip retakes, peace and legacy saves retain their original limits', () => {
  const sprint = { ...last(), sprint: true }
  assert.equal(addStop(sprint, shot('C')).status, 'lost')
  assert.equal(addStop(sprint, shot('C'), { label: 'end' }).status, 'won')
  assert.equal(photosLeft({ ...fresh(), sprint: true }), 5)
  for (const game of [fresh(), inPeace(last()), inPeace(sprint)]) {
    assert.equal(photosLeft(game), Infinity)
    assert.equal(addStop(game, shot('C')).lives, 3)
  }
  assert.ok(isGame(last()))
  for (const photoLimit of [1, 2, 3.1, 6, '4', null]) assert.ok(!isGame({ ...last(), photoLimit }))
  assert.ok(isGame({ ...fresh(), photoLimit: 2 }))
})

test('clues are available at the last photo even on the shortest round', () => {
  assert.ok(canNudge(last()))
  assert.ok(!canNudge({ ...last(), sprint: true }))
  assert.ok(!canNudge({ ...last(), photoLimit: 5 }))
})
