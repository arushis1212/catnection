import test from 'node:test'
import assert from 'node:assert/strict'
import { extractLinks } from '../src/wikitext.js'
import { answersFor } from '../src/verified.js'

function fixture(articles, override = {}) {
  const calls = []
  const wiki = {
    resolve: async title => title,
    lookup: async title => ({ title, isExact: true }),
    linkingTo: async target => Object.keys(articles).filter(title =>
      extractLinks(articles[title]).some(link => link.target === target)),
    sharedSources: async () => [],
    otherMeanings: async () => [],
    describe: async titles => new Map(titles.map(title => [title, { title }])),
    fetchPages: async (titles, options) => {
      calls.push({ titles, options })
      return titles.flatMap(title => {
        const text = articles[title]
        return text ? [{ title, aliases: [], text, links: extractLinks(text), card: { title, image: title + '.jpg', views: 25 } }] : []
      })
    },
    ...override,
  }
  return { calls, wiki }
}

const articles = {
  Parrot: 'These birds eat [[Fruit]].',
  Fruit: 'One example is the [[Tomato]].',
  Tomato: 'A common ingredient in [[Pizza]].',
  Pizza: 'A dish.',
}

test('verify a practice route in a single request, including images and live citations', async () => {
  const { wiki, calls } = fixture(articles)
  const { routes, about } = await answersFor(wiki, 'Parrot', 'Pizza')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].options.keepText, true)
  assert.deepEqual(routes[0].stops, ['Parrot', 'Fruit', 'Tomato', 'Pizza'])
  assert.deepEqual(routes[0].legs.map(l => l.article), ['Parrot', 'Fruit', 'Tomato'])
  assert.equal(about.get('Fruit').image, 'Fruit.jpg')
})

test('a legitimate early finish shortens the route without appending unplayed steps', async () => {
  const { wiki } = fixture({ ...articles, Fruit: 'A topping on [[Pizza]].' })
  const { routes } = await answersFor(wiki, 'Parrot', 'Pizza')
  assert.deepEqual(routes[0].stops, ['Parrot', 'Fruit', 'Pizza'])
  assert.equal(routes[0].legs.length, 2)
})

test('the player’s own solution triggers a wider search before showing the same stops', async () => {
  const { wiki } = fixture({ ...articles, Parrot: 'Birds eat [[Fruit]] or [[Pesto]].', Pesto: 'A topping on [[Pizza]].' })
  const played = 'Fruit|Tomato'
  const result = await answersFor(wiki, 'Parrot', 'Pizza', { played })
  assert.deepEqual(result.routes.map(r => r.stops), [['Parrot', 'Pesto', 'Pizza']])
  const same = await answersFor(fixture(articles).wiki, 'Parrot', 'Pizza', { played })
  assert.ok(same.warning)
  assert.equal(same.routes.length, 1)
})

test('multiple daily answers share one load and only valid distinct wins survive', async () => {
  const { wiki, calls } = fixture({
    Octopus: 'An [[Arm]] or [[8]] of them.',
    Arm: 'Linked to [[Muscle]].',
    Muscle: 'Useful for [[Dance]].',
    Dance: 'Includes [[Breakdancing]].',
    Breakdancing: 'Part of [[Hip-hop]].',
    'Hip-hop': 'A genre.',
    '8': 'A number.',
    'Eighth note': 'An eighth note is a musical note played for one eighth the duration of a whole note.',
    Music: 'Includes [[Hip-hop]].',
  })
  const { routes } = await answersFor(wiki, 'Octopus', 'Hip-hop')
  assert.equal(calls.length, 1)
  assert.equal(new Set(calls[0].titles).size, calls[0].titles.length)
  assert.equal(routes.length, 2)
  assert.equal(routes[0].stops[1], '8')
  assert.equal(routes[1].stops[1], 'Arm')
})

test('discard obsolete examples and use the usual graph search', async () => {
  const { wiki, calls } = fixture({
    ...articles, Parrot: 'This has a new link to [[Oven]].', Oven: 'A way to prepare [[Pizza]].',
  })
  const { routes } = await answersFor(wiki, 'Parrot', 'Pizza')
  assert.deepEqual(routes[0].stops, ['Parrot', 'Oven', 'Pizza'])
  assert.ok(calls.some(c => !c.options?.keepText))
})

test('a custom pair uses the existing search without sample checks', async () => {
  const { wiki, calls } = fixture({ Vine: 'Grows [[Grapes]].', Grapes: 'Made into [[Raisins]].', Raisins: 'A snack.' })
  const { routes } = await answersFor(wiki, 'Vine', 'Raisins')
  assert.deepEqual(routes[0].stops, ['Vine', 'Grapes', 'Raisins'])
  assert.ok(calls.every(c => !c.options?.keepText))
})

test('retry graph search when the proof batch fails, but propagate cancellation', async () => {
  const { wiki } = fixture(articles)
  const fetchPages = wiki.fetchPages
  let fail = new Error('Incomplete article')
  wiki.fetchPages = (titles, options) => {
    if (options?.keepText) throw fail
    return fetchPages(titles)
  }
  const { routes } = await answersFor(wiki, 'Parrot', 'Pizza')
  assert.deepEqual(routes[0].stops, ['Parrot', 'Fruit', 'Tomato', 'Pizza'])
  fail = new DOMException('Aborted', 'AbortError')
  await assert.rejects(answersFor(wiki, 'Parrot', 'Pizza'), { name: 'AbortError' })
})

test('looking for others really searches and preserves a good answer on failure', async () => {
  const { wiki, calls } = fixture(articles)
  const previous = await answersFor(wiki, 'Parrot', 'Pizza')
  const again = await answersFor(wiki, 'Parrot', 'Pizza', { previous })
  assert.ok(calls.some(c => !c.options?.keepText))
  assert.deepEqual(again.routes[0].stops, previous.routes[0].stops)
  wiki.resolve = async () => { throw new Error('Offline') }
  const fallback = await answersFor(wiki, 'Parrot', 'Pizza', { previous })
  assert.equal(fallback.routes, previous.routes)
  assert.equal(fallback.about, previous.about)
  assert.ok(fallback.warning)
  await assert.rejects(answersFor(wiki, 'Vine', 'Raisins'), /Offline/)
})

test('a missing optional branch does not erase a valid route', async () => {
  const { wiki } = fixture({
    Octopus: 'This [[Arm]] reaches a goal.',
    Arm: 'A clue for [[Hip-hop]].',
    'Hip-hop': 'A genre.',
  })
  const { routes } = await answersFor(wiki, 'Octopus', 'Hip-hop')
  assert.deepEqual(routes.map(r => r.stops), [['Octopus', 'Arm', 'Hip-hop']])
})

test('alternate plans that now finish at the same stop yield just one route', async () => {
  const { wiki } = fixture({
    Croissant: 'Made in a [[Bakery]].',
    Bakery: 'Featured in a film starring [[Bruce Lee]].',
    'Bruce Lee': 'An actor.',
  })
  const { routes } = await answersFor(wiki, 'Croissant', 'Bruce Lee')
  assert.deepEqual(routes.map(r => r.stops), [['Croissant', 'Bakery', 'Bruce Lee']])
})
