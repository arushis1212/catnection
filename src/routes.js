import { isPlace, isTooBroad } from './broad.js'
import { backgroundReference, catchAll } from './closeness.js'

const MAX_ROUTES = 3
const HOP_COST = 8
const GENERIC_PENALTY = 14
const PLACE_PENALTY = 10
const PLACE_TO_PLACE_PENALTY = 80
const UNKNOWN_LINK_COST = 5
const MUTUAL_BONUS = 1.5
const MIN_LINK_COST = 0.5
/** An extra route is only worth showing if it is about as good as the best one. */
const EXTRA_ROUTE_RATIO = 1.6
const EXTRA_ROUTE_SLACK = 12

/** Combines what is already known about a pair with another mention of it. */
function strengthen(known, found) {
  if (!known) return found
  const strength = link => backgroundReference(link) ? 0 : link.isPassing ? 1 : 2
  const difference = strength(found) - strength(known)
  const preferFound = difference ? difference > 0 : found.cost < known.cost
  const closest = preferFound ? found : known
  const isMutual = known.isMutual || known.article !== found.article
  const bonus = isMutual && !known.isMutual ? MUTUAL_BONUS : 0
  return { ...closest, isMutual, cost: Math.max(MIN_LINK_COST, closest.cost - bonus) }
}

/**
 * Builds a graph from parsed pages. A link counts in both directions, because
 * "A mentions B" connects the two either way. Each edge keeps the sentence
 * where the pair is most closely tied.
 */
export function buildGraph(pages, otherNames = new Map(), descriptions = new Map()) {
  const realTitle = new Map([...otherNames, ...pages.flatMap((p) => p.aliases.map((alias) => [alias, p.title]))])
  const neighbours = new Map()
  const connect = (a, b, evidence) => {
    if (!neighbours.has(a)) neighbours.set(a, new Map())
    neighbours.get(a).set(b, evidence)
  }
  for (const page of pages) {
    for (const { target: name, before, label, after, cost = UNKNOWN_LINK_COST, isPassing } of page.links) {
      const target = realTitle.get(name) ?? name
      if (target === page.title) continue
      const found = { article: page.title, before, label, after, cost, isMutual: false, isPassing }
      const evidence = strengthen(neighbours.get(page.title)?.get(target), found)
      connect(page.title, target, evidence)
      connect(target, page.title, evidence)
    }
  }
  const described = new Map([...pages.map((p) => [p.title, p.description ?? '']), ...descriptions])
  return { neighbours, described }
}

/** A one-off aside can support a chosen stop. The final hop needs a closer tie. */
export const canFinish = link => Boolean(link && !backgroundReference(link) &&
  (link.isMutual || (!link.isPassing && !catchAll(link.before))))

/** People, companies and works are capitalised mid-sentence; plain words are not. */
function isNamed({ neighbours }, title) {
  return [...neighbours.get(title).values()].some(({ article, before, label }) =>
    article !== title && before && /^\p{Lu}/u.test(label))
}

function createJudge(graph) {
  const known = new Map()
  const about = (title) => {
    if (!known.has(title)) {
      const isPlaceStop = isPlace(title, graph.described.get(title) ?? '')
      const cost = Math.log2(1 + graph.neighbours.get(title).size)
        + (isNamed(graph, title) ? 0 : GENERIC_PENALTY) + (isPlaceStop ? PLACE_PENALTY : 0)
      known.set(title, { cost, isPlaceStop })
    }
    return known.get(title)
  }
  /** Squaring makes one flimsy link worse than several solid ones. */
  const hop = (a, b) => HOP_COST + graph.neighbours.get(a).get(b).cost ** 2
    + (about(a).isPlaceStop && about(b).isPlaceStop ? PLACE_TO_PLACE_PENALTY : 0)
  return { hop, stop: (title) => about(title).cost }
}

/** All routes with up to two middle stops, and the best three-stop route through each centre. */
function listCandidates(graph, from, to, allowed) {
  const { neighbours } = graph
  const { hop, stop } = createJudge(graph)
  const near = (title) => [...(neighbours.get(title)?.keys() ?? [])].filter((t) => t !== from && t !== to && allowed(t))
  const startCost = new Map(near(from).map((p) => [p, hop(from, p) + stop(p)]))
  const finishers = near(to).filter((q) => canFinish(neighbours.get(to).get(q)))
  const endCost = new Map(finishers.map((q) => [q, hop(q, to) + stop(q)]))

  const direct = canFinish(neighbours.get(from)?.get(to)) ? [{ middles: [], cost: 0 }] : []
  const one = [...startCost].filter(([p]) => endCost.has(p))
    .map(([p, cost]) => ({ middles: [p], cost: cost + hop(p, to) }))
  const two = [...startCost].flatMap(([p, cost]) => near(p).filter((q) => endCost.has(q))
    .map((q) => ({ middles: [p, q], cost: cost + hop(p, q) + endCost.get(q) })))

  const cheapest = (centre, costs) => near(centre).reduce((best, t) => {
    if (!costs.has(t)) return best
    const cost = costs.get(t) + hop(centre, t)
    return !best || cost < best.cost ? { title: t, cost } : best
  }, null)
  const centres = new Set([...startCost.keys()].flatMap(near))
  const three = [...centres].flatMap((m) => {
    const p = cheapest(m, startCost)
    const q = cheapest(m, endCost)
    return p && q && p.title !== q.title ? [{ middles: [p.title, m, q.title], cost: p.cost + stop(m) + q.cost }] : []
  })
  return [...direct, ...one, ...two, ...three].sort((a, b) => a.cost - b.cost)
}

/** Keeps the best routes that share no middle stop, dropping weak extras. */
function pickSeparate(candidates) {
  return candidates.reduce((picked, candidate) => {
    const used = new Set(picked.flatMap((c) => c.middles))
    const limit = picked.length ? picked[0].cost * EXTRA_ROUTE_RATIO + EXTRA_ROUTE_SLACK : Infinity
    const isWanted = picked.length < MAX_ROUTES && candidate.cost <= limit && !candidate.middles.some((t) => used.has(t))
    return isWanted ? [...picked, candidate] : picked
  }, [])
}

const baseName = (title) => title.replace(/\s*\(.*\)$/, '').toLowerCase()

/** Decides which articles may be stops. Remembers answers, as it is asked constantly. */
function createFilter(from, to, allowBroad) {
  const ends = [baseName(from), baseName(to)]
  const answers = new Map()
  const isSpinOff = (title) => ends.some((end) => ` ${title.toLowerCase()} `.replace(/[^\p{L}\p{N}]+/gu, ' ').includes(` ${end} `))
  return (title) => {
    if (!answers.has(title)) answers.set(title, allowBroad || (!isTooBroad(title) && !isSpinOff(title)))
    return answers.get(title)
  }
}

export function findRoutes(graph, from, to, { allowBroad = true } = {}) {
  const interesting = listCandidates(graph, from, to, createFilter(from, to, false))
  const candidates = interesting.length || !allowBroad ? interesting : listCandidates(graph, from, to, createFilter(from, to, true))
  return pickSeparate(candidates).map(({ middles, cost }) => {
    const stops = [from, ...middles, to]
    return { stops, score: cost, legs: stops.slice(1).map((stop, i) => graph.neighbours.get(stops[i]).get(stop)) }
  })
}
