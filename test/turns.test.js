import test from 'node:test'
import assert from 'node:assert/strict'
import { createClock } from '../src/clock.js'
import { shareText, createGame, inPeace } from '../src/game.js'
import { compareLink } from '../src/recap.js'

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
