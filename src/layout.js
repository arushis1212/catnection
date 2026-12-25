// Works out where every line and station sits. Drawn like a transit map:
// straight runs joined by 45° bends.

const VERTICAL_BELOW = 860
const LANE_OFFSETS = [0, -1, 1]
const ACROSS = { edge: 17, laneGap: 120, top: 70, bottom: 80, leadShare: 0.16, maxLead: 200, overlap: 60 }
const DOWN = { edge: 17, top: 64, bottom: 64, lead: 30, corner: 14, stopGap: 84 }

const point = (x, y) => ({ x: Math.round(x), y: Math.round(y) })
const spread = (count, start, end) =>
  Array.from({ length: count }, (_, i) => start + ((end - start) * (i + 1)) / (count + 1))
const toPath = (points) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ')

function across(routes, width) {
  const middle = routes.length > 1 ? ACROSS.top + ACROSS.laneGap : ACROSS.top + 40
  const height = routes.length > 2 ? middle + ACROSS.laneGap + ACROSS.bottom : middle + ACROSS.bottom + 20
  const start = point(ACROSS.edge, middle)
  const end = point(width - ACROSS.edge, middle)
  // The shared trunk runs under the end names, so no bend cuts through them.
  const bendStart = ACROSS.edge + Math.min(ACROSS.maxLead, width * ACROSS.leadShare)
  const bendEnd = bendStart + ACROSS.laneGap
  const inset = bendEnd - ACROSS.overlap
  const lines = routes.map((route, i) => {
    const y = middle + LANE_OFFSETS[i] * ACROSS.laneGap
    const bends = i === 0 ? [] : [
      point(bendStart, middle), point(bendEnd, y),
      point(width - bendEnd, y), point(width - bendStart, middle),
    ]
    // Every lane spreads its stations over the same span, so they line up.
    const xs = spread(route.stops.length - 2, inset, width - inset)
    return { path: toPath([start, ...bends, end]), stations: xs.map((x) => point(x, y)), spacing: (width - 2 * inset) / (xs.length + 1) }
  })
  return { isVertical: false, height, start, end, lines }
}

/** A short sideways step from the trunk to a lane, with cut corners. */
const branch = (x, y, direction) => {
  const { edge, corner } = DOWN
  return [
    point(edge, y), point(edge + corner, y + direction * corner),
    point(x - corner, y + direction * corner), point(x, y + 2 * direction * corner),
  ]
}

function down(routes, width) {
  const mostStops = Math.max(...routes.map((r) => r.stops.length - 2), 1)
  const laneGap = Math.floor((width - DOWN.edge) / Math.max(routes.length, 2))
  const reach = DOWN.lead + 2 * DOWN.corner
  const first = DOWN.top + reach
  const last = first + DOWN.stopGap * mostStops
  const height = last + reach + DOWN.bottom
  const start = point(DOWN.edge, DOWN.top)
  const end = point(DOWN.edge, height - DOWN.bottom)
  const lines = routes.map((route, i) => {
    const x = DOWN.edge + i * laneGap
    const bends = i === 0 ? [] : [
      ...branch(x, DOWN.top + DOWN.lead, 1),
      ...branch(x, height - DOWN.bottom - DOWN.lead, -1).reverse(),
    ]
    const ys = spread(route.stops.length - 2, first - DOWN.stopGap / 2, last + DOWN.stopGap / 2)
    return { path: toPath([start, ...bends, end]), stations: ys.map((y) => point(x, y)), spacing: laneGap }
  })
  return { isVertical: true, height, start, end, lines }
}

export const layoutMap = (routes, width) => (width < VERTICAL_BELOW ? down : across)(routes, width)
