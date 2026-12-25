import { isTooBroad } from './broad.js'
import { buildGraph, findRoutes } from './routes.js'

const LINKED_SAMPLE = 40
const LINKING_SAMPLE = 20
const LINKING_POOL = 60
const ENOUGH_ROUTES = 3
const MAX_ROUNDS = 2
const MAX_NAME_CHECKS = 5
const VARIETY = 1.5

const shuffle = (items) => items
  .map((item) => ({ item, order: Math.random() }))
  .sort((a, b) => a.order - b.order)
  .map(({ item }) => item)

export const pickSample = (titles, limit) => shuffle([...new Set(titles)]).slice(0, limit)

/** Takes the most closely tied links, with a little chance so reruns differ. */
export function pickClosest(links, limit) {
  const costs = new Map()
  for (const { target, cost } of links) costs.set(target, Math.min(cost, costs.get(target) ?? Infinity))
  return [...costs]
    .map(([title, cost]) => ({ title, order: cost + Math.random() * VARIETY }))
    .sort((a, b) => a.order - b.order)
    .slice(0, limit)
    .map(({ title }) => title)
}

/** Chooses which neighbours of an endpoint to open next. */
async function chooseNeighbours(wiki, page, opened) {
  const useful = (title) => !isTooBroad(title) && !opened.has(title)
  const linking = await wiki.linkingTo(page.title, LINKING_POOL)
  return [
    ...pickClosest(page.links.filter((l) => useful(l.target)), LINKED_SAMPLE),
    ...pickSample(linking.filter(useful), LINKING_SAMPLE),
  ]
}

async function resolveBoth(wiki, fromText, toText) {
  const [from, to] = await Promise.all([wiki.resolve(fromText), wiki.resolve(toText)])
  if (from === to) throw new Error(`Those are the same thing on Wikipedia (${from}). Zero degrees!`)
  return [from, to]
}

/**
 * Looks up the real name and description of each stop. Either can change which
 * route is best (two names for one article, or a stop that turns out to be a
 * town), so plan again until nothing new is learned.
 */
async function nameRoutes(wiki, pages, from, to) {
  let otherNames = new Map()
  let descriptions = new Map()
  let routes = []
  let about = new Map()
  for (let check = 0; check < MAX_NAME_CHECKS; check += 1) {
    routes = findRoutes(buildGraph(pages, otherNames, descriptions), from, to)
    if (!routes.length) break
    about = await wiki.describe([...new Set(routes.flatMap((r) => r.stops))])
    const renamed = [...about].filter(([stop, { title }]) => stop !== title).map(([stop, { title }]) => [stop, title])
    const isSettled = !renamed.length && routes.every((r) => r.stops.every((s) => descriptions.has(s)))
    if (isSettled) break
    descriptions = new Map([...descriptions, ...[...about.values()].map((a) => [a.title, a.description ?? ''])])
    otherNames = new Map([...otherNames, ...renamed])
  }
  return { routes, about }
}

/**
 * Opens both articles, then a sample of the articles around each, until
 * the two neighbourhoods meet. The sample is random, so rerunning can
 * turn up different routes.
 */
export async function connect(wiki, fromText, toText, onProgress = () => {}) {
  const [from, to] = await resolveBoth(wiki, fromText, toText)
  onProgress({ from, to, opened: 0 })

  const ends = await wiki.fetchPages([from, to])
  const endPage = (title) => ends.find((p) => p.title === title) ?? { title, aliases: [], links: [] }
  let pages = ends
  const interestingRoutes = () => findRoutes(buildGraph(pages), from, to, { allowBroad: false })
  let routes = interestingRoutes()

  for (let round = 0; round < MAX_ROUNDS && routes.length < ENOUGH_ROUTES; round += 1) {
    const opened = new Set(pages.flatMap((p) => [p.title, ...p.aliases]))
    onProgress({ from, to, opened: pages.length })
    const picks = await Promise.all([from, to].map((t) => chooseNeighbours(wiki, endPage(t), opened)))
    const fetched = await wiki.fetchPages([...new Set(picks.flat())])
    pages = [...new Map([...pages, ...fetched].map((p) => [p.title, p])).values()]
    routes = interestingRoutes()
    if (routes.length) break
  }

  const named = await nameRoutes(wiki, pages, from, to)
  if (!named.routes.length) throw new Error(`No route between ${from} and ${to} this time. Try again to search different articles.`)
  return { from, to, ...named, opened: pages.length }
}
