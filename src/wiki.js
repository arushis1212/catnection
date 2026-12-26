import { exactFact } from './facts.js'
import { extractLinks, firstLinks, normalizeTitle } from './wikitext.js'

const API = 'https://en.wikipedia.org/w/api.php'
const CLIENT_NAME = 'wikipedia-link-game/1.0'
const BATCH_SIZE = 10
const CONCURRENCY = 4
const THUMBNAIL_PX = 330
const CARD_OPTIONS = { pvipdays: 30, piprop: 'thumbnail', pithumbsize: THUMBNAIL_PX, pilimit: 'max' }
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

// One news event or a viral post should not change the value of a move.
function typicalViews(byDay) {
  const counts = Object.values(byDay ?? {}).filter(n => Number.isFinite(n) && n >= 0).sort((a, b) => a - b)
  if (!counts.length) return undefined
  return (counts[Math.floor((counts.length - 1) / 2)] + counts[Math.floor(counts.length / 2)]) / 2
}

const simplify = (text) => text.toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]/gu, '')
const linksTo = (title) => `linksto:"${title.replace(/["\\]/g, '')}"`

const isAmbiguous = (page) => page.pageprops?.disambiguation !== undefined
const isRealPage = (page) => !page.missing && !page.invalid && !isAmbiguous(page)

// A search for a work also turns up sequels, lists and namesakes. Require
// the same name and a matching Wikipedia qualifier or short description.
function matchesWork(page, { name, year, kind }) {
  const [, base, detail] = /^(.+?)(?: \(([^()]+)\))?$/.exec(page.title)
  const key = text => text.toLowerCase().replace(/^the /, '')
  if (key(base) !== key(name)) return false
  const description = (page.description ?? '').toLowerCase()
  const edition = detail?.match(/\b\d{4}\b/) ?? description.match(/^\d{4}\b/)
  if (year && edition?.[0] !== year) return false
  const label = (detail?.toLowerCase() ?? description).replace(/ (directed|written) by /, ' by ')
  const kinds = [kind]
  if (kind === 'book') kinds.push('novel')
  if (kind === 'tv series') kinds.push('television series')
  return kinds.some(type => label === type || label.endsWith(' ' + type) ||
    (!detail && (' ' + label).includes(' ' + type + ' by ')))
}

const contentOf = (page) => page?.revisions?.[0]?.slots?.main?.content ?? ''
function requiredContent(page) {
  const text = contentOf(page)
  if (!text.trim()) throw new Error('Wikipedia returned an incomplete article. Try again.')
  return text
}
const cardOf = (page) => ({
  title: page.title, description: page.description ?? '', image: page.thumbnail?.source ?? '', views: typicalViews(page.pageviews),
})

function toPage(raw, redirects, keepText) {
  const text = keepText ? requiredContent(raw) : contentOf(raw)
  const followed = redirects.filter((r) => r.to === raw.title).map((r) => r.from)
  const known = (raw.redirects ?? []).map((r) => r.title)
  return {
    title: raw.title,
    aliases: [...new Set([...followed, ...known].map(normalizeTitle))],
    description: raw.description ?? '',
    links: extractLinks(text),
    ...(keepText ? { text, card: cardOf(raw) } : {}),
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

  /** What an ambiguous word can mean. Wikipedia lists the usual meanings first. */
  async function meaningsOf(title) {
    const result = await query({
      titles: title, redirects: 1, prop: 'pageprops|revisions', ppprop: 'disambiguation', rvprop: 'content', rvslots: 'main',
    })
    return firstLinks(contentOf(result.pages?.find(isAmbiguous)))
      .filter((meaning) => !/^Lists? of |\(disambiguation\)$/.test(meaning))
  }

  /**
   * Finds the article someone meant. `isExact` is false when it is only the best guess,
   * and `meanings` lists what an ambiguous word such as "toast" can stand for.
   * A qualified guess can return `works` for the player to confirm first.
   */
  async function lookup(text, { work } = {}) {
    const title = normalizeTitle(text.replace(/[|#<>[\]{}]/g, ' '))
    // Wikipedia normalizes only the first letter. Try title case in the same
    // request, giving the typed spelling priority even when it redirects.
    const capitalized = title.replace(/ \p{Ll}/gu, (part) => part.toUpperCase())
    const titles = [...new Set([title, capitalized])]
    const direct = await query({ titles: titles.join('|'), redirects: 1, prop: 'pageprops', ppprop: 'disambiguation' })
    const matches = (direct.pages ?? []).filter((page) => !page.invalid && !page.missing)
    const primary = direct.redirects?.find((redirect) => redirect.from === title)?.to ?? title
    const match = matches.find((page) => page.title === primary) ?? matches[0]
    if (match && isRealPage(match)) {
      // A redirect may simply translate "action movie" to "action film".
      // Preserve literal phrases before looking for a work called "Action".
      const canonical = match.title.toLowerCase()
      const subject = work?.name.toLowerCase()
      if (!work || canonical === title.toLowerCase() ||
          (!work.year && (canonical === subject + ' ' + work.kind ||
            /ated$/.test(subject) && canonical === subject.replace(/ated$/, 'ation')))) {
        return { title: match.title, isExact: true }
      }
      if (matchesWork(match, work)) return { works: [match] }
    }
    if (work) {
      // Some "name movie" redirects point to a franchise or list. Search
      // once for actual titles and let the player confirm before judging.
      const name = work.name.replace(/["\\]/g, '')
      const search = [`intitle:"${name}"`, `"${work.kind}"`, work.year].filter(Boolean).join(' ')
      const result = await query({
        generator: 'search', gsrsearch: search, gsrlimit: 10, gsrnamespace: 0,
        prop: 'pageprops|description', ppprop: 'disambiguation',
      })
      const works = (result.pages ?? []).filter(page => isRealPage(page) && matchesWork(page, work))
        .sort((a, b) => a.index - b.index)
      return { works }
    }
    const meanings = match ? await meaningsOf(match.title) : []
    if (meanings.length) return { title: meanings[0], isExact: false, meanings }
    const found = await query({
      generator: 'search', gsrsearch: title, gsrlimit: 5, gsrnamespace: 0, prop: 'pageprops', ppprop: 'disambiguation',
    })
    const hits = [...(found.pages ?? [])].filter(isRealPage).sort((a, b) => a.index - b.index)
    const best = hits.find((hit) => simplify(hit.title) === simplify(title)) ?? hits[0]
    if (!best) throw new Error(`Wikipedia couldn’t find “${text}”. Try another name for it.`)
    return { title: best.title, isExact: simplify(best.title) === simplify(title) }
  }

  const resolve = async (text) => (await lookup(text)).title
  const otherMeanings = (title) => meaningsOf(`${title} (disambiguation)`)

  async function fetchBatch(titles, keepText) {
    const props = 'revisions|redirects|description|pageprops'
    const result = await query({
      titles: titles.join('|'), redirects: 1, prop: keepText ? `${props}|pageimages|pageviews` : props,
      ppprop: 'disambiguation', rvprop: 'content', rvslots: 'main', rdlimit: 'max', ...(keepText ? CARD_OPTIONS : {}),
    })
    const pages = (result.pages ?? []).filter(isRealPage)
    return pages.map((raw) => toPage(raw, result.redirects ?? [], keepText))
  }

  const fetchPages = async (titles, { keepText = false } = {}) =>
    (await mapWithLimit(inBatches(titles, BATCH_SIZE), CONCURRENCY, (batch) => fetchBatch(batch, keepText))).flat()

  async function linkingTo(title, limit) {
    const result = await query({
      list: 'search', srsearch: linksTo(title), srlimit: limit, srnamespace: 0, srprop: '',
    })
    return (result.search ?? []).map((hit) => hit.title)
  }

  /** Fetch just the source text for the strongest shared results in one round trip. */
  async function sharedSources(titles, limit) {
    const result = await query({
      generator: 'search', gsrsearch: titles.map(linksTo).join(' '), gsrlimit: limit, gsrnamespace: 0,
      prop: 'revisions|pageprops', ppprop: 'disambiguation', rvprop: 'content', rvslots: 'main',
    })
    return (result.pages ?? []).filter(isRealPage).sort((a, b) => a.index - b.index)
      .map((page) => ({ title: page.title, text: requiredContent(page) }))
  }

  /** Short descriptions, pictures and final names for the stops on the map. */
  async function describe(titles) {
    const result = await query({
      titles: titles.join('|'), redirects: 1, prop: 'description|pageimages|pageviews', ...CARD_OPTIONS,
    })
    const byTitle = new Map((result.pages ?? []).map((page) => [page.title, cardOf(page)]))
    const redirected = new Map((result.redirects ?? []).map((r) => [r.from, r.to]))
    return new Map(titles.map((t) => [t, byTitle.get(redirected.get(t) ?? t) ?? { title: t, description: '', image: '' }]))
  }

  /** Article names that complete what someone is typing. */
  async function suggest(text) {
    const result = await query({ list: 'prefixsearch', pssearch: text, pslimit: SUGGESTIONS, psnamespace: 0 })
    return (result.prefixsearch ?? []).map((hit) => hit.title)
  }

  async function dialogueFor(title) {
    const search = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*',
      prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: title, redirects: 1 })
    const response = await withPatience(ask('https://en.wikiquote.org/w/api.php?' + search), patience)
    return contentOf(response.query?.pages?.find(p => p.title === title))
  }

  async function factFor(a, b) {
    const params = new URLSearchParams({ action: 'wbgetentities', format: 'json', origin: '*',
      sites: 'enwiki', titles: [a, b].join('|'), props: 'claims|sitelinks', sitefilter: 'enwiki' })
    const data = await withPatience(ask('https://www.wikidata.org/w/api.php?' + params), Math.min(4000, patience))
    return exactFact(data.entities ?? {}, a, b)
  }

  return { factFor, lookup, resolve, otherMeanings, fetchPages, linkingTo, sharedSources, describe, suggest, dialogueFor }
}
