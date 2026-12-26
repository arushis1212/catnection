import test from 'node:test'
import assert from 'node:assert/strict'
import { createClock, needsRetryTime } from '../src/clock.js'
import { shareText, createGame, inPeace } from '../src/game.js'
import { compareLink } from '../src/recap.js'

test('reading time is bounded even if the tab was suspended right after a move', () => {
  let time = 0, tick, ended = 0
  const clock = createClock({
    seconds: 45, now: () => time, every: fn => { tick = fn }, cancel() {},
    onTick: (fraction, seconds) => {
      assert.ok(fraction <= 1)
      assert.equal(seconds, Math.min(45, Math.max(0, Math.ceil((47500 - time) / 1000))))
    },
    onEnd: () => ended++,
  })
  clock.restart(2500)
  for (time of [1000, 2500, 3500, 47499]) tick()
  time = 60000
  assert.equal(clock.submit(), false)
  tick()
  assert.equal(ended, 1)
})

test('a quick guess ends reading time and pauses the clock throughout a slow lookup', () => {
  let time = 0, tick, seconds
  const clock = createClock({
    seconds: 45, now: () => time, every: fn => { tick = fn }, cancel() {},
    onTick: (_, value) => { seconds = value }, onEnd: () => assert.fail('Unexpected timeout'),
  })
  clock.restart(2500)
  time = 300
  assert.ok(clock.submit())
  time += 90000
  tick()
  clock.resume()
  assert.equal(seconds, 45)
  time += 1000
  tick()
  assert.equal(seconds, 44)
})

test('submitting at the buzzer takes just one timestamp', () => {
  let time = 0, ended = 0
  const clock = createClock({
    seconds: 45, now: () => time++, every() {}, cancel() {}, onTick() {}, onEnd: () => ended++,
  })
  clock.restart()
  time = 44999
  assert.equal(clock.submit(), true)
  assert.equal(time, 45000)
  clock.resume()
  assert.equal(ended, 1)
})

test('a clarification near the buzzer gets five seconds once, never a fresh turn', () => {
  let time = 0, tick, ended = 0, left
  const clock = createClock({
    seconds: 45, now: () => time, every: fn => { tick = fn }, cancel() {},
    onTick: (_, seconds) => { left = seconds }, onEnd: () => ended++,
  })
  clock.restart()
  time = 44950
  assert.ok(clock.submit())
  time += 10000 // looking up meanings
  clock.resume({ clarifying: true })
  assert.equal(left, 5)
  time += 4100
  assert.ok(clock.submit())
  clock.resume({ clarifying: true })
  assert.equal(left, 1)
  time += 900
  tick()
  assert.equal(ended, 1)
  clock.resume({ clarifying: true })
  assert.equal(ended, 1)

  clock.restart()
  time += 30000
  assert.ok(clock.submit())
  clock.resume({ clarifying: true })
  assert.equal(left, 15)
  time += 14000
  assert.ok(clock.submit())
  clock.resume()
  assert.equal(left, 1)
  assert.ok(clock.submit())
  clock.resume({ clarifying: true })
  assert.equal(left, 5)
})

test('a failed lookup and a clarification share one grace period per countdown', () => {
  let time = 0, left
  const clock = createClock({
    seconds: 45, now: () => time, every() {}, cancel() {}, onEnd: () => assert.fail('Unexpected timeout'),
    onTick: (_, value) => { left = value },
  })
  clock.restart()
  time = 44950
  assert.ok(clock.submit())
  time += 30000
  clock.resume({ clarifying: needsRetryTime(undefined) })
  assert.equal(left, 5)
  time += 4300
  assert.ok(clock.submit())
  clock.resume({ clarifying: needsRetryTime({ kind: 'choose' }) })
  assert.equal(left, 1)
  for (const reason of ['ambiguous', 'uncertain', 'tried', 'weak', 'place', 'date', 'topic']) {
    assert.equal(needsRetryTime({ kind: 'refused', reason }), ['ambiguous', 'uncertain'].includes(reason))
  }
  assert.equal(needsRetryTime({ kind: 'unsure' }), true)
  assert.equal(needsRetryTime({ kind: 'repeat' }), false)
})

test('a late click triggers timeout exactly once even if the browser delayed the tick', () => {
  let now = 0, ended = 0, tick
  const clock = createClock({
    seconds: 45, now: () => now, every: callback => { tick = callback }, cancel() {},
    onTick() {}, onEnd: () => ended++,
  })
  clock.restart()
  now = 45001
  assert.equal(clock.submit(), false)
  tick()
  assert.equal(ended, 1)
  clock.restart()
  now += 44999
  assert.equal(clock.submit(), true)
  now += 60000
  tick()
  assert.equal(ended, 1)
  clock.resume()
  now += 1
  tick()
  assert.equal(ended, 2)
})

test('score and route shares preserve the challenge mode and keep guesses out of score links', () => {
  const home = 'https://example.org/'
  const sprint = { ...createGame({ title: 'Cat' }, { title: 'Ship' }), sprint: true,
    stops: [{ title: 'Secret', points: 50 }], status: 'won' }
  const url = home + '?from=Cat&to=Ship&play=1&daily=21'
  const score = shareText(sprint, 'Daily #21', url)
  assert.doesNotMatch(score, /Secret/)
  assert.match(score, /Sprint/)
  const params = new URL(score.split('\n').at(-1)).searchParams
  assert.equal(params.get('daily'), '21')
  assert.equal(params.get('sprint'), '1')
  assert.equal(new URL(compareLink(sprint, home)).searchParams.get('sprint'), '1')
  const peace = new URL(compareLink(inPeace(sprint), home))
  assert.ok(peace.searchParams.has('peace'))
  assert.ok(!peace.searchParams.has('sprint') && !peace.searchParams.has('play'))
})
