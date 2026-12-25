import test from 'node:test'
import assert from 'node:assert/strict'
import { connect, pickSample } from '../src/search.js'
import { createWiki } from '../src/wiki.js'

const page = (title, ...targets) => ({
  title, aliases: [], links: targets.map((target) => ({ target, before: '', label: target, after: '' })),
})
const fakeWiki = (pages) => ({
  resolve: async (q) => { if (!pages[q]) throw new Error(`missing ${q}`); return q },
  fetchPages: async (ts) => ts.flatMap((t) => pages[t] ?? []),
  linkingTo: async () => [],
  describe: async (stops) => new Map(stops.map((s) => [s, { title: s }])),
})

test('connects through pages it has to open', async () => {
  const wiki = fakeWiki({ A: page('A', 'P'), P: page('P', 'Q'), B: page('B', 'Q'), Q: page('Q') })
  const result = await connect(wiki, 'A', 'B')
  assert.deepEqual(result.routes[0].stops, ['A', 'P', 'Q', 'B'])
})

test('rejects two names for the same thing', async () => {
  await assert.rejects(connect(fakeWiki({ A: page('A') }), 'A', 'A'), /same/)
})

test('samples without duplicates and within the limit', () => {
  const s = pickSample(['a', 'a', 'b', 'c', 'd'], 3)
  assert.equal(s.length, 3)
  assert.equal(new Set(s).size, 3)
})

const reply = (body, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => body })

test('resolve follows redirects', async () => {
  const wiki = createWiki({ fetchFn: reply({ query: { pages: [{ title: 'John F. Kennedy' }] } }) })
  assert.equal(await wiki.resolve('JFK'), 'John F. Kennedy')
})

test('resolve falls back to search when a page of meanings lists none', async () => {
  const replies = [
    { query: { pages: [{ title: 'Mercury', pageprops: { disambiguation: '' } }] } },
    { query: { pages: [{ title: 'Mercury' }] } },
    { query: { pages: [{ title: 'Mercury', index: 1, pageprops: { disambiguation: '' } }, { title: 'Mercury (planet)', index: 2 }] } },
  ]
  const wiki = createWiki({ fetchFn: async () => ({ ok: true, json: async () => replies.shift() }) })
  assert.equal(await wiki.resolve('Mercury'), 'Mercury (planet)')
})

test('an ambiguous word lists its meanings, the most common first', async () => {
  const content = "'''Toast''' may be:\n* [[Toast (food)]], [[bread]] browned by [[heat]]\n* [[Toast (salutation)|A toast]], a drink\n== See also ==\n* [[Roast]]"
  const replies = [
    { query: { pages: [{ title: 'Toast', pageprops: { disambiguation: '' } }] } },
    { query: { pages: [{ title: 'Toast', revisions: [{ slots: { main: { content } } }] }] } },
  ]
  const wiki = createWiki({ fetchFn: async () => ({ ok: true, json: async () => replies.shift() }) })
  assert.deepEqual(await wiki.lookup('toast'), { title: 'Toast (food)', isExact: false, meanings: ['Toast (food)', 'Toast (salutation)'] })
})

test('resolve explains when nothing matches', async () => {
  await assert.rejects(createWiki({ fetchFn: reply({}) }).resolve('zxqj'), /couldn’t find “zxqj”/)
})

test('fetchPages parses content and keeps redirect names', async () => {
  const wiki = createWiki({ fetchFn: reply({ query: {
    redirects: [{ from: 'JFK', to: 'John F. Kennedy' }],
    pages: [{ title: 'John F. Kennedy', revisions: [{ slots: { main: { content: 'Saw [[Berlin]].' } } }] }, { title: 'Gone', missing: true }],
  } }) })
  const pages = await wiki.fetchPages(['JFK', 'Gone'])
  assert.equal(pages.length, 1)
  assert.deepEqual(pages[0].aliases, ['JFK'])
  assert.equal(pages[0].links[0].target, 'Berlin')
})

test('network and API failures become readable errors', async () => {
  await assert.rejects(createWiki({ fetchFn: reply({}, false) }).resolve('x'), /Wikipedia/)
  await assert.rejects(createWiki({ fetchFn: reply({ error: { info: 'bad' } }) }).resolve('x'), /Wikipedia/)
  await assert.rejects(createWiki({ fetchFn: async () => { throw new TypeError('offline') } }).resolve('x'), /Wikipedia/)
})

test('linkingTo lists titles', async () => {
  assert.deepEqual(await createWiki({ fetchFn: reply({ query: { search: [{ title: 'Tea' }] } }) }).linkingTo('Matcha', 5), ['Tea'])
})

test('describe maps the original name to the final title', async () => {
  const wiki = createWiki({ fetchFn: reply({ query: {
    redirects: [{ from: 'JFK', to: 'John F. Kennedy' }],
    pages: [{ title: 'John F. Kennedy', description: 'US president', thumbnail: { source: 'https://x/y.jpg' }, pageviews: { a: 10, b: 30, c: null } }],
  } }) })
  const about = await wiki.describe(['JFK', 'Other'])
  assert.deepEqual(about.get('JFK'), { title: 'John F. Kennedy', description: 'US president', image: 'https://x/y.jpg', views: 20 })
  assert.equal(about.get('Other').title, 'Other')
})

const busy = { ok: false, status: 429, headers: new Headers({ 'retry-after': '2' }) }

test('waits as long as Wikipedia asks, then retries', async () => {
  const waits = []
  const replies = [busy, { ok: true, status: 200, json: async () => ({ query: { pages: [{ title: 'Tea' }] } }) }]
  const wiki = createWiki({ fetchFn: async () => replies.shift(), wait: async (ms) => { waits.push(ms) } })
  assert.equal(await wiki.resolve('tea'), 'Tea')
  assert.deepEqual(waits, [2000])
})

test('says Wikipedia is busy when retries run out', async () => {
  await assert.rejects(createWiki({ fetchFn: async () => busy, wait: async () => {} }).resolve('tea'), /short break/)
})

test('keeps looking when the only quick route is through a broad page', async () => {
  const wiki = fakeWiki({ A: page('A', 'Japan', 'P'), P: page('P', 'Q'), B: page('B', 'Japan', 'Q'), Q: page('Q') })
  assert.deepEqual((await connect(wiki, 'A', 'B')).routes[0].stops, ['A', 'P', 'Q', 'B'])
})

test('falls back to a broad page when nothing else connects', async () => {
  const wiki = fakeWiki({ A: page('A', 'Japan'), B: page('B', 'Japan') })
  assert.deepEqual((await connect(wiki, 'A', 'B')).routes[0].stops, ['A', 'Japan', 'B'])
})

test('two names for one article never make two routes', async () => {
  const describe = async (stops) => new Map(stops.map((s) => [s, { title: s === 'Dunkin' ? 'Dunkin Donuts' : s }]))
  const wiki = { ...fakeWiki({ A: page('A', 'Dunkin', 'Dunkin Donuts'), B: page('B', 'Dunkin', 'Dunkin Donuts') }), describe }
  assert.deepEqual((await connect(wiki, 'A', 'B')).routes.map((r) => r.stops), [['A', 'Dunkin Donuts', 'B']])
})

test('gives up on a connection that never answers', async () => {
  const stalled = createWiki({ fetchFn: () => new Promise(() => {}), patience: 20 })
  await assert.rejects(stalled.resolve('tea'), /didn’t answer/)
})
