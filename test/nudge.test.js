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

test('keep the destination out of clue text and avoid redirects to earlier stops', () => {
  assert.equal(nudge([ingredient], ['Bread', 'Pastry']), null)
  for (const [target, used] of [['Myths', 'Myth'], ['Viking', 'Vikings'], ['Sound wave', 'Sound'], ['Milk protein', 'Milk']]) {
    const link = { ...ingredient, target, label: target.toLowerCase() }
    assert.equal(nudge([link], ['Start', used, 'Goal']), null)
    assert.equal(nudge([link, ingredient], ['Start', used, 'Goal']).title, 'Butter')
  }
})

test('prefer a whole sentence to a fragment, long passage or violent example', () => {
  for (const override of [
    { before: '…a pastry chef working with ' }, { after: ' inside the…' },
    { after: ' before brushing the' }, { after: ' ' + 'very '.repeat(40) + 'well.' },
    { before: 'A history of weapons made from ' },
  ]) assert.equal(nudge([{ ...ingredient, ...override }], []), null)
  const link = { ...ingredient, after: ' before the baker folds the dough.'.repeat(4) }
  const hint = nudge([link], [])
  assert.equal(hint.clue, link.before + 'b•••••' + link.after)
})

test('skip subjectless fragments and ambiguous labels with competing senses', () => {
  assert.equal(nudge([{ ...ingredient, before: 'is a type of pastry baked with ' }], []), null)
  assert.equal(nudge([ingredient, { ...ingredient, target: 'Butter (film)' }], []), null)
})
