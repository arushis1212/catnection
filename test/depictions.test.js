import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame } from '../src/game.js'
import { createReferee } from '../src/referee.js'
import { depictionProof } from '../src/specifics.js'
import { extractLinks, readArticle } from '../src/wikitext.js'

function page(title, text = '') {
  return { title, text, aliases: [], links: extractLinks(text), ...readArticle(text), card: { views: 50 } }
}

const flowers = page('Flower', 'Flowers feature extensively in art across many cultures.')
const stillLife = page('Painting', 'A still life is a work of art depicting natural objects (fruit, flowers, or shells).')

test('a genre list needs independent prose about the depicted subject', () => {
  const proof = depictionProof(flowers, stillLife)
  assert.equal(proof.article, 'Painting')
  assert.equal(proof.label, 'flowers')
  assert.equal(proof.before + proof.label + proof.after, stillLife.text)
  assert.equal(proof.related.article, 'Flower')
  assert.equal(proof.related.label, 'art')
  assert.equal(depictionProof(page('Fruit', 'Fruit grows on trees.'), stillLife), null)
  assert.equal(depictionProof(flowers, page('Painting', 'Some artists sell other goods (books, flowers, or food).')), null)
  assert.equal(depictionProof(flowers, page('Painting', 'A still life is a work of art depicting objects (flower pots, or shells).')), null)
})

test('an explicit depiction in either article identifies both subject and medium', () => {
  const bird = page('Bird', 'Birds are often portrayed in drawings.')
  const drawing = depictionProof(bird, page('Drawing'))
  assert.equal(drawing.article, 'Bird')
  assert.equal(drawing.label, 'drawings')
  assert.equal(drawing.before + drawing.label + drawing.after, bird.text)
  assert.equal(depictionProof(bird, page('Photography')), null)
  for (const [medium, artwork] of [['Photography', 'Photographs'], ['Painting', 'Paintings'],
    ['Drawing', 'Drawings'], ['Sculpture', 'Sculptures']]) {
    const topic = page(medium, artwork + ' depict butterflies and bees.')
    assert.equal(depictionProof(page('Butterfly'), topic).label, 'butterflies')
  }
})

test('a genre example supports an intermediate move in either direction but cannot win', async () => {
  const end = page('Destination', 'A faraway place.')
  const judge = createReferee({
    fetchPages: async titles => [flowers, stillLife, end].filter(p => titles.includes(p.title)),
    lookup: async title => ({ title, isExact: true }),
    sharedSources: async () => [],
    otherMeanings: async () => [],
  })
  for (const [from, to] of [[flowers, stillLife], [stillLife, flowers]]) {
    const result = await judge(createGame(from, end), to.title)
    assert.equal(result.kind, 'stop')
    assert.equal(result.stop.leg.relation, 'Depiction')
    assert.equal((await judge(createGame(from, to), to.title)).kind, 'refused')
  }
})

test('painted surfaces, negations, captions and conflicting senses are not depictions', () => {
  const painting = page('Painting')
  assert.equal(depictionProof(page('Wall', 'Walls are often painted white.'), painting), null)
  assert.equal(depictionProof(page('Crowd', 'Crowds are drawn to the festival.'), page('Drawing')), null)
  assert.equal(depictionProof(page('Bird', 'Birds are never portrayed in drawings.'), page('Drawing')), null)
  assert.equal(depictionProof(flowers, page('Painting', '[[File:Art.jpg|thumb|Paintings depict flowers.]]')), null)
  assert.equal(depictionProof(page('Bat'), page('Painting', 'Some paintings depict [[Baseball bat|bats]].')), null)
  assert.equal(depictionProof(page('Pouch (marsupial)'), page('Painting', 'Paintings depict pouches.')), null)
  assert.equal(depictionProof(page('Rose'), page('Painting', 'Portrait paintings depict Rose.')), null)
})
