import test from 'node:test'
import assert from 'node:assert/strict'
import { count, startCounting } from '../src/visits.js'

function openPage(hostname) {
  const added = []
  globalThis.window = {}
  globalThis.location = { hostname, href: `https://${hostname}/?from=My+secret&to=Tea&play=1` }
  globalThis.document = { createElement: () => ({ dataset: {} }), head: { append: (node) => added.push(node) } }
  return added
}

test('loads the counter on the real site, with its automatic counting off', () => {
  const added = openPage('catnection.vercel.app')
  startCounting()
  assert.equal(added.length, 1)
  assert.equal(added[0].src, '/_vercel/insights/script.js')
  assert.equal(added[0].dataset.disableAutoTrack, '1')
})

test('counts nothing while developing', () => {
  const added = openPage('localhost')
  startCounting()
  count('/daily')
  assert.equal(added.length, 0)
  assert.equal(window.vaq, undefined)
})

test('steps counted before the counter arrives are kept in order', () => {
  openPage('catnection.vercel.app')
  startCounting()
  count('/daily')
  count('/daily/won')
  assert.deepEqual(window.vaq.map(([kind, step]) => [kind, step.path]), [['pageview', '/daily'], ['pageview', '/daily/won']])
})

test('never passes on what someone typed', () => {
  openPage('catnection.vercel.app')
  startCounting()
  count('/challenge')
  assert.ok(!JSON.stringify(window.vaq).includes('secret'))
})
