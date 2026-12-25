import { extractLinks, normalizeTitle } from './wikitext.js'

const API = 'https://en.wikipedia.org/w/api.php'
const CLIENT_NAME = 'wikipedia-link-game/1.0'
const BATCH_SIZE = 10
const CONCURRENCY = 4
const THUMBNAIL_PX = 330
const SUGGESTIONS = 6
const MAX_ATTEMPTS = 3
const DEFAULT_WAIT_S = 1
const MAX_WAIT_S = 5
const PATIENCE_MS = 30_000
const BUSY_STATUSES = new Set([429, 503])

const BUSY_MESSAGE = 'Wikipedia is asking for a short break. Wait a few seconds and try again.'

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms) })

const inBatches = (items, size) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))

async function mapWithLimit(items, limit, task) {
  const groups = inBatches(items, limit)
  let results = []
  for (const group of groups) results = [...results, ...(await Promise.all(group.map(task)))]
  return results
}

/** Gives up on a stalled connection, so nobody is stuck waiting for an answer. */
async function withPatience(work, ms) {
  let timer
  const tooSlow = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer within ${ms} ms`)), ms)
  })
  try {
    return await Promise.race([work, tooSlow])
  } finally {
    clearTimeout(timer)
  }
}

function averageViews(byDay) {
  const counts = Object.values(byDay ?? {}).filter(Number.isFinite)
  return counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : undefined
}

const simplify = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

const isRealPage = (page) => !page.missing && !page.invalid && page.pageprops?.disambiguation === undefined

function toPage(raw, redirects, keepText) {
  const text = raw.revisions?.[0]?.slots?.main?.content ?? ''
  const followed = redirects.filter((r) => r.to === raw.title).map((r) => r.from)
  const known = (raw.redirects ?? []).map((r) => r.title)
  return {
    title: raw.title,
    aliases: [...new Set([...followed, ...known].map(normalizeTitle))],
    description: raw.description ?? '',
    links: extractLinks(text),
    ...(keepText ? { text } : {}),
  }
}

export function createWiki({ fetchFn = (...args) => fetch(...args), signal, wait = sleep, patience = PATIENCE_MS } = {}) {
  /** Wikipedia limits bursts of requests, so wait as long as it asks and retry. */
  async function request(url, attempt = 1) {
    const response = await fetchFn(url, { headers: { 'Api-User-Agent': CLIENT_NAME }, signal })
    if (!BUSY_STATUSES.has(response.status) || attempt >= MAX_ATTEMPTS) return response
    const asked = Number(response.headers?.get('retry-after')) || DEFAULT_WAIT_S * attempt
    await wait(Math.min(asked, MAX_WAIT_S) * 1000)
    return request(url, attempt + 1)
  }

  async function ask(url) {
    const response = await request(url)
    if (BUSY_STATUSES.has(response.status)) throw new Error(BUSY_MESSAGE)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const body = await response.json()
    if (body.error) throw new Error(body.error.info)
    return body
  }

  async function query(params) {
    const search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...params })
    try {
      const body = await withPatience(ask(`${API}?${search}`), patience)
      return body.query ?? {}
    } catch (cause) {
      if (cause.name === 'AbortError' || cause.message === BUSY_MESSAGE) throw cause
      throw new Error('Wikipedia didn’t answer. Check your connection and try again.', { cause })
    }
  }

  /** Finds the article someone meant. `isExact` is false when it is only the best search result. */
  async function lookup(text) {
    const title = text.replace(/[|#<>[\]{}]/g, ' ').trim()
    const direct = await query({ titles: title, redirects: 1, prop: 'pageprops', ppprop: 'disambiguation' })
    const exact = direct.pages?.find(isRealPage)
    if (exact) return { title: exact.title, isExact: true }
    const found = await query({
      generator: 'search', gsrsearch: title, gsrlimit: 5, gsrnamespace: 0, prop: 'pageprops', ppprop: 'disambiguation',
    })
    const best = [...(found.pages ?? [])].sort((a, b) => a.index - b.index).find(isRealPage)
    if (!best) throw new Error(`Wikipedia couldn’t find “${text}”. Try another name for it.`)
    return { title: best.title, isExact: simplify(best.title) === simplify(title) }
  }

  const resolve = async (text) => (await lookup(text)).title

  async function fetchBatch(titles, keepText) {
    const result = await query({
      titles: titles.join('|'), redirects: 1, prop: 'revisions|redirects|description', rvprop: 'content', rvslots: 'main', rdlimit: 'max',
    })
    return (result.pages ?? []).filter(isRealPage).map((raw) => toPage(raw, result.redirects ?? [], keepText))
  }

  const fetchPages = async (titles, { keepText = false } = {}) =>
    (await mapWithLimit(inBatches(titles, BATCH_SIZE), CONCURRENCY, (batch) => fetchBatch(batch, keepText))).flat()

  async function linkingTo(title, limit) {
    const result = await query({
      list: 'search', srsearch: `linksto:"${title.replace(/"/g, '')}"`, srlimit: limit, srnamespace: 0, srprop: '',
    })
    return (result.search ?? []).map((hit) => hit.title)
  }

  /** Short descriptions, pictures and final names for the stops on the map. */
  async function describe(titles) {
    const result = await query({
      titles: titles.join('|'), redirects: 1, prop: 'description|pageimages|pageviews', pvipdays: 30, piprop: 'thumbnail', pithumbsize: THUMBNAIL_PX, pilimit: 'max',
    })
    const byTitle = new Map((result.pages ?? []).map((p) => [
      p.title, { title: p.title, description: p.description ?? '', image: p.thumbnail?.source ?? '', views: averageViews(p.pageviews) },
    ]))
    const redirected = new Map((result.redirects ?? []).map((r) => [r.from, r.to]))
    return new Map(titles.map((t) => [t, byTitle.get(redirected.get(t) ?? t) ?? { title: t, description: '', image: '' }]))
  }

  /** Article names that complete what someone is typing. */
  async function suggest(text) {
    const result = await query({ list: 'prefixsearch', pssearch: text, pslimit: SUGGESTIONS, psnamespace: 0 })
    return (result.prefixsearch ?? []).map((hit) => hit.title)
  }

  return { lookup, resolve, fetchPages, linkingTo, describe, suggest }
}
