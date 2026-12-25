import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const HOME = 'https://catnection.vercel.app/'
const MAX_TITLE = 60
const MAX_DESCRIPTION = 160
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const page = read('index.html')

test('the title and description fit in a search result', () => {
  const title = page.match(/<title>([^<]+)</)[1]
  const description = page.match(/<meta name="description" content="([^"]+)"/)[1]
  assert.ok(title.startsWith('Catnection') && title.length <= MAX_TITLE, title)
  assert.ok(description.length <= MAX_DESCRIPTION, String(description.length))
})

test('the page explains itself before any script runs', () => {
  const body = page.slice(page.indexOf('<body>'))
  assert.match(body, /<h1[^>]*>[^<]{20,}<\/h1>/)
  for (const fact of ['What is Catnection?', 'free daily', 'Wikipedia', '45 seconds']) assert.ok(body.includes(fact), fact)
})

test('the facts for search engines are valid and name the site', () => {
  const facts = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1])['@graph']
  const site = facts.find((f) => f['@type'] === 'WebSite')
  assert.deepEqual([site.name, site.url], ['Catnection', HOME])
  assert.ok(facts.some((f) => f['@type'].includes('VideoGame') && f.isAccessibleForFree))
})

test('robots.txt welcomes everyone and points to the sitemap', () => {
  const robots = read('robots.txt')
  assert.match(robots, /User-agent: \*\nAllow: \//)
  assert.ok(!robots.includes('Disallow: /'))
  assert.ok(robots.includes(`Sitemap: ${HOME}sitemap.xml`))
  assert.ok(read('sitemap.xml').includes(`<loc>${HOME}</loc>`))
})

test('every script is fetched early, so none waits for another', () => {
  const early = [...page.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]).sort()
  assert.deepEqual(early, readdirSync(new URL('../src', import.meta.url)).map((f) => `src/${f}`).sort())
})

test('the address for search engines is not in the page, where chat apps would follow it', () => {
  assert.ok(!page.includes('rel="canonical"'))
  assert.match(read('src/main.js'), /canonical/)
})

test('the page still proves to Google whose it is', () => {
  assert.match(page.slice(0, page.indexOf('</head>')), /<meta name="google-site-verification" content="[\w-]{20,}">/)
})
