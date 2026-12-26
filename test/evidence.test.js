import test from 'node:test'
import assert from 'node:assert/strict'
import { createWiki } from '../src/wiki.js'
import { createReferee } from '../src/referee.js'
import { createGame } from '../src/game.js'
import { dialogue, contextualTarget, sharedExplanation } from '../src/evidence.js'
import { extractLinks } from '../src/wikitext.js'

const article = (title, text, description = '') => ({ title, aliases: [], text, description, links: extractLinks(text), noteLinks: [], card: {} })

test('short lines of recurring dialogue need a verified work and a specific topic', async () => {
  const work = article('Orbit', 'A quest.', 'An animated film')
  const item = article('Lantern', 'A portable lamp.')
  const end = article('Home', 'A place.')
  const text = "[[w:Orbit|Orbit]] is a film.\n:'''Mae''': Where is the lantern?\n:'''Bo''': A lantern! Water, water!"
  assert.equal(dialogue(text, work, item).label, 'lantern')
  assert.equal(dialogue(text.replace('w:Orbit', 'w:Elsewhere'), work, item), null)
  assert.equal(dialogue(text.split('\n').slice(0, 2).join('\n'), work, item), null)
  assert.equal(dialogue(text, work, { title: 'Water' }), null)
  let reads = 0
  const judge = createReferee({
    lookup: async title => ({ title, isExact: true }),
    fetchPages: async () => [work, item, end],
    sharedSources: async () => [],
    dialogueFor: async () => { reads++; return text },
  })
  const stop = await judge(createGame(work, end), item.title)
  assert.equal(stop.stop.leg.wikiquote, true)
  assert.equal(stop.stop.leg.article, 'Orbit')
  const goal = await judge(createGame(work, item), item.title)
  assert.equal(goal.reason, 'weak')
  assert.equal(reads, 1)
})

test('the dialogue lookup uses the exact title and ignores unrelated redirects', async () => {
  const wiki = createWiki({ fetchFn: async url => {
    assert.equal(new URL(url).hostname, 'en.wikiquote.org')
    assert.equal(new URL(url).searchParams.get('titles'), 'Orbit & Moon')
    return { ok: true, json: async () => ({ query: { pages: [{ title: 'Moon' }] } }) }
  } })
  assert.equal(await wiki.dialogueFor('Orbit & Moon'), '')
})

test('ambiguous partial names need a clear leader, and exact titles take precedence', () => {
  const ride = article('Fair', 'Ride the [[Big wheel]]. This is a [[Big Wheel (1900)|Big Wheel]].')
  ride.noteLinks = [{ target: 'Big Wheel (1900)', label: 'Big Wheel' }]
  assert.equal(contextualTarget(ride, 'Big wheel'), 'Big wheel')
  const page = article('Series', '[[Alma Reed]] and [[Alma Parks]].')
  assert.equal(contextualTarget(page, 'Alma', true), null)
  const episode = article('Episode', '[[Alma Reed]] and [[Alma Parks]]. [[Alma Reed]] returns.')
  assert.equal(contextualTarget(episode, 'Alma', true), 'Alma Reed')
  assert.equal(contextualTarget(episode, 'Alma'), null)
  assert.equal(contextualTarget(episode, 'Alma (song)', true), null)
})

test('a shared article still needs a relationship beyond a shopping list', () => {
  const first = { title: 'Pear' }
  const second = { title: 'Walnut' }
  assert.equal(sharedExplanation('They sell pears, walnuts and cherries.', first, second), null)
  assert.equal(sharedExplanation('Pears are tasty. Walnuts are fresh.', first, second), null)
})

test('a piece of a title cannot supply a different sense of that word', async () => {
  const page = article('Bass guitar', 'Bass guitar is a musical instrument. The bass is played in many styles.')
  const fish = article('Bass (fish)', 'The bass is a fish. A bass can swim.')
  const judge = createReferee({
    lookup: async title => ({ title, isExact: true }),
    fetchPages: async () => [page, fish],
    sharedSources: async () => [],
  })
  const call = await judge(createGame(page, fish), fish.title)
  assert.equal(call.kind, 'miss')
})
