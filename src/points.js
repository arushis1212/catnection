// Points for a stop: the fewer people look it up on Wikipedia, the more it is worth.

const MAX_POINTS = 100
const MIN_POINTS = 10
const UNKNOWN_POINTS = 50
const OBSCURE_VIEWS = 50
const FAMOUS_VIEWS = 20000

const TIERS = [
  { from: 80, name: 'Deep cut', square: '🟪' },
  { from: 55, name: 'Rare', square: '🟦' },
  { from: 30, name: 'Solid', square: '🟨' },
  { from: 0, name: 'Too famous', square: '⬜' },
]

export function pointsFor(dailyViews) {
  if (!Number.isFinite(dailyViews)) return UNKNOWN_POINTS
  const fame = Math.log(Math.max(1, dailyViews) / OBSCURE_VIEWS) / Math.log(FAMOUS_VIEWS / OBSCURE_VIEWS)
  const points = MAX_POINTS - fame * (MAX_POINTS - MIN_POINTS)
  return Math.round(Math.min(MAX_POINTS, Math.max(MIN_POINTS, points)))
}

export const tierFor = (points) => TIERS.find((tier) => points >= tier.from)
