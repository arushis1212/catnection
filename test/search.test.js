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

test('lowercase multiword guesses find title case without overriding an existing redirect', async () => {
  const pages = [{ title: 'Blue Moon' }, { title: 'Lunar event' }]
  const redirects = [{ from: 'Blue moon', to: 'Lunar event' }]
  const wiki = createWiki({ fetchFn: async (url) => {
    assert.equal(new URL(url).searchParams.get('titles'), 'Blue moon|Blue Moon')
    return reply({ query: { pages, redirects } })()
  } })
  assert.deepEqual(await wiki.lookup('blue moon'), { title: 'Lunar event', isExact: true })
  const missing = createWiki({ fetchFn: reply({ query: { pages: [{ title: 'Blue moon', missing: true }, pages[0]] } }) })
  assert.deepEqual(await missing.lookup('blue moon'), { title: 'Blue Moon', isExact: true })
})

test('a leading article does not turn an otherwise matching search result into a typo', async () => {
  const replies = [
    { query: { pages: [{ title: 'The colosseum', missing: true }] } },
    { query: { pages: [{ title: 'Colosseum', index: 1 }] } },
  ]
  const wiki = createWiki({ fetchFn: async () => ({ ok: true, json: async () => replies.shift() }) })
  assert.deepEqual(await wiki.lookup('the colosseum'), { title: 'Colosseum', isExact: true })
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
    { query: { pages: [{ title: 'Toast', pageprops: { disambiguation: '' }, revisions: [{ slots: { main: { content } } }] }] } },
  ]
  const wiki = createWiki({ fetchFn: async () => ({ ok: true, json: async () => replies.shift() }) })
  assert.deepEqual(await wiki.lookup('toast'), { title: 'Toast (food)', isExact: false, meanings: ['Toast (food)', 'Toast (salutation)'] })
})

test('a primary article can have a separate page of meanings', async () => {
  const wiki = createWiki({ fetchFn: async (url) => {
    const params = new URL(url).searchParams
    assert.equal(params.get('titles'), 'Gladiator (disambiguation)')
    assert.equal(params.get('redirects'), '1')
    return reply({ query: { pages: [{
      title: 'Gladiator (disambiguation)', pageprops: { disambiguation: '' },
      revisions: [{ slots: { main: { content: '* [[Gladiator]]\n* [[Gladiator (2000 film)]]' } } }],
    }] } })()
  } })
  assert.deepEqual(await wiki.otherMeanings('Gladiator'), ['Gladiator', 'Gladiator (2000 film)'])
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

test('the referee gets the photo and scoring data together with the article', async () => {
  const page = {
    title: 'Harbor', description: 'Sheltered water', thumbnail: { source: 'harbor.jpg' }, pageviews: { a: 200, b: 400 },
    revisions: [{ slots: { main: { content: 'A place for [[ships]].' } } }],
  }
  const wiki = createWiki({ fetchFn: async (url) => {
    const props = new URL(url).searchParams.get('prop').split('|')
    for (const prop of ['pageimages', 'pageviews', 'revisions']) assert.ok(props.includes(prop))
    return reply({ query: { pages: [page] } })()
  } })
  const [result] = await wiki.fetchPages(['Harbor'], { keepText: true })
  assert.deepEqual(result.card, { title: 'Harbor', description: 'Sheltered water', image: 'harbor.jpg', views: 300 })
  const partial = createWiki({ fetchFn: reply({ query: { pages: [{ title: 'Harbor' }] } }) })
  await assert.rejects(partial.fetchPages(['Harbor'], { keepText: true }), /incomplete article/)
})

test('network and API failures become readable errors', async () => {
  await assert.rejects(createWiki({ fetchFn: reply({}, false) }).resolve('x'), /Wikipedia/)
  await assert.rejects(createWiki({ fetchFn: reply({ error: { info: 'bad' } }) }).resolve('x'), /Wikipedia/)
  await assert.rejects(createWiki({ fetchFn: async () => { throw new TypeError('offline') } }).resolve('x'), /Wikipedia/)
})

test('linkingTo lists titles', async () => {
  assert.deepEqual(await createWiki({ fetchFn: reply({ query: { search: [{ title: 'Tea' }] } }) }).linkingTo('Matcha', 5), ['Tea'])
})

test('sharedSources requests articles linking both titles and skips disambiguation pages', async () => {
  const wiki = createWiki({ fetchFn: async (url) => {
    const params = new URL(url).searchParams
    assert.equal(params.get('gsrsearch'), 'linksto:"Water" linksto:"Salt"')
    assert.equal(params.get('gsrlimit'), '5')
    return reply({ query: { pages: [
      { title: 'Ambiguous', pageprops: { disambiguation: '' } },
      { title: 'Brine', revisions: [{ slots: { main: { content: '[[Salt]] in [[water]].' } } }] },
    ] } })()
  } })
  assert.deepEqual(await wiki.sharedSources(['Water', 'Salt'], 5), [{ title: 'Brine', text: '[[Salt]] in [[water]].' }])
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
