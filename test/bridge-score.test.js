import test from 'node:test'
import assert from 'node:assert/strict'
import { scoreMove } from '../src/points.js'

const page = (title, topics, sentences = []) => ({
  title, sentences, aliases: [],
  links: [...topics, ...Array.from({ length: 60 }, (_, i) => title + ' reference ' + i)].map(target => ({ target })),
})
const craft = page('Workshop', ['Bark', 'Tannin', 'Acacia', 'Timber'])
const material = page('Cork', ['Bark', 'Acacia', 'Buoyancy', 'Flotation'])
const goal = page('Life jacket', ['Buoyancy', 'Flotation'])
const use = { article: 'Workshop', before: 'The acacia bark is pressed with ', label: 'cork', after: ' for insulation.' }
const arrival = { article: 'Life jacket', before: 'A buoyant layer of ', label: 'cork', after: ' keeps the wearer afloat.' }

test('a shared category in the descriptions cannot earn a different-subject bonus', () => {
  const a = { ...page('Marble', [], ['The marble is polished.']), description: 'Metamorphic rock' }
  const b = { ...page('Slate', [], ['The slate is quarried.']), description: 'Fine-grained rock made from shale' }
  const leg = { article: a.title, before: 'Other stones at the quarry include ', label: 'slate', after: '.', cost: 3 }
  const move = scoreMove(a, b, leg, 100, null, goal, arrival)
  assert.ok(move.points < 50)
  assert.ok(!move.breakdown.some(([label]) => label === 'Different subject matter'))
})

test('a detail supported by two shared topics earns credit even without a hyperlink', () => {
  const detail = scoreMove(craft, material, use, 900, null, goal)
  assert.ok(detail.points >= 65)
  const finish = scoreMove(craft, material, use, 900, null, goal, arrival)
  assert.ok(finish.points > detail.points)
  assert.equal(finish.breakdown.reduce((total, [, n]) => total + n, 0), finish.points)
  const generic = { ...use, before: 'They once ran out of ' }
  assert.ok(scoreMove(craft, material, generic, 900, null, goal).points <= 45)
  const aside = { ...use, after: ' for insulation (not for decoration).' }
  assert.equal(scoreMove(craft, material, aside, 900, null, goal).points, detail.points)
  assert.ok(scoreMove(craft, material, { ...use, before: 'The acacia bark is compared with ' }, 900, null, goal, arrival).points <= 35)
})

test('independent explanations at both ends of a route can corroborate a bridge', () => {
  const plain = { ...use, before: 'The handles contain a thin layer of ' }
  const score = (leg, last, next = material) => scoreMove(craft, next, leg, 50, null, goal, last).points
  assert.ok(score(plain, arrival) >= 65)
  assert.ok(score(plain, null) <= 45)
  assert.ok(score(plain, { ...arrival, article: craft.title }) <= 45)
  assert.ok(score(plain, { ...arrival, label: 'stopper' }) <= 45)
  assert.ok(score({ ...plain, before: 'They do not contain ' }, arrival) <= 45)
  assert.ok(score(plain, arrival, page('Cork', ['Bark'])) <= 45)
  const tree = { ...material, title: 'Tree' }
  assert.ok(score({ ...plain, label: 'tree' }, { ...arrival, label: 'tree' }, tree) <= 45)
})

test('a process shared by two distant subjects can make a good bridge even if it is repeated', () => {
  const current = page('Orchid', ['Dormancy'], ['A plant.', 'It flowers.', 'They resist drying.',
    'Drying is harmful.', 'The seeds survive drying.', 'They tolerate drying.'])
  const next = page('Drying', ['Dormancy', 'Preservation'])
  const target = page('Raisin', ['Preservation'])
  const first = { article: 'Orchid', before: 'The seeds tolerate ', label: 'drying', after: ' for long periods.' }
  const last = { article: 'Raisin', before: 'Grapes lose moisture during ', label: 'drying', after: '.' }
  const score = finish => scoreMove(current, next, first, 10, null, target, finish)
  assert.ok(score(last).points >= 60)
  assert.ok(score(null).points <= 45)
  assert.ok(score({ ...last, before: 'The texture is similar to ' }).points <= 45)
})

test('a named design can beat a film with exactly the goal’s title', () => {
  const animal = page('Panda', [])
  const product = page('Panda Parade', [], ['Panda Parade is a brand of biscuits.'])
  const target = page('Chocolate', [])
  const design = { article: product.title, before: 'Each biscuit is in the shape of a ', label: 'panda', after: '.' }
  const finish = { article: product.title, before: 'The centres are filled with ', label: 'chocolate', after: '.' }
  const specific = scoreMove(animal, product, design, 75, null, target, finish)
  assert.ok(specific.points >= 70 && specific.points < 90, 'the name itself still supplies a clue')
  assert.ok(specific.breakdown.some(([label]) => label === 'A design based on the subject'))
  const described = { ...design, after: ', with pictures of it running, jumping, dancing, reading, or sleeping.' }
  const list = { ...design, after: ', an owl, a rabbit, a dog, a horse, or a mouse.' }
  const negated = { ...described, before: 'The biscuit is not shaped like a ' }
  const score = leg => scoreMove(animal, product, leg, 75, null, target, finish).points
  assert.equal(score(described), specific.points)
  assert.ok(score(list) < 60)
  assert.ok(score(negated) < 60)
  const wordOnly = scoreMove(animal, product, { ...design, before: 'The word is ' }, 75, null, target, finish)
  assert.ok(wordOnly.points < 60)
  const film = page('Film', [])
  const namesake = page('Panda (1988 film)', [], ['Panda is a film about animals.'])
  const same = scoreMove(film, namesake, { article: namesake.title, before: 'Panda is a ', label: 'film', after: '.' },
    200, null, animal, { cost: 2 })
  assert.ok(same.points < 50)
  assert.match(same.reason, /title/)
})
