import test from 'node:test'
import assert from 'node:assert/strict'
import { canNudge, nudge } from '../src/nudge.js'
import { extractLinks } from '../src/wikitext.js'

const game = { status: 'playing', stops: [] }
const ingredient = { target: 'Butter', label: 'butter', before: 'The pastry is layered with ', after: ' and baked.', cost: 2 }

test('help waits for a miss or three stops and stays out of timed sprints', () => {
  assert.equal(canNudge(game, false), false)
  assert.equal(canNudge({ ...game, stops: ['A', 'B'] }, false), false)
  assert.equal(canNudge(game, true), true)
  assert.equal(canNudge({ ...game, stops: ['A', 'B', 'C'] }, false), true)
  assert.equal(canNudge({ ...game, sprint: true }, true), false)
  assert.equal(canNudge({ ...game, sprint: true, isPeaceful: true }, true), true)
  for (const status of ['won', 'lost']) assert.equal(canNudge({ ...game, status }, true), false)
})

test('the clue hides an explicit linked word and leaves the article unchanged', () => {
  const links = extractLinks('The pastry is layered with [[butter]] and baked.')
  const hint = nudge(links, ['Croissant', 'Nachos'])
  assert.deepEqual(hint, { title: 'Butter', clue: 'The pastry is layered with b••••• and baked.' })
  assert.equal(links[0].label, 'butter')
  assert.deepEqual(nudge(links, ['Croissant', 'Food']), hint)
  assert.equal(nudge(links, ['Butter']), null)
  assert.equal(nudge(links, ['Butter (film)']), null)
})

test('ignore incidental mentions, misleading link labels, repeats, dates and countries', () => {
  for (const override of [
    { target: 'Chile', label: 'Chile' }, { target: '1969', label: '1969' },
    { isPassing: true }, { cost: 7 }, { target: 'Butter (film)' },
    { label: 'salt' }, { before: 'Butter is spread on bread using a ' },
    { before: '', after: '' },
  ]) assert.equal(nudge([{ ...ingredient, ...override }], []), null)
  assert.equal(nudge([], []), null)
})

test('favour short, accessible terms and mask the whole phrase, including plurals', () => {
  const links = extractLinks('Bakers often sell [[bread roll]]s alongside freshly baked loaves.')
  const hint = nudge([{ ...ingredient, target: 'Polysaccharide', label: 'polysaccharide', cost: 4 }, ...links], [])
  assert.equal(hint.title, 'Bread roll')
  assert.match(hint.clue, /b•••• r••••/)
  assert.doesNotMatch(hint.clue, /bread|roll/i)
})
