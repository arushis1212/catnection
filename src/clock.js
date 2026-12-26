const TICK_MS = 100

/**
 * A countdown that can be paused. It measures real time instead of counting
 * ticks, so a slow or hidden tab cannot stretch it.
 */
export function createClock({ seconds, onTick, onEnd, now = () => performance.now(), every = setInterval, cancel = clearInterval }) {
  const full = seconds * 1000
  let left = full
  let startedAt = null
  let timer = null

  const remaining = () => Math.max(0, startedAt === null ? left : left - (now() - startedAt))
  function pause() {
    left = remaining()
    startedAt = null
    cancel(timer)
  }
  function tick() {
    if (startedAt === null) return
    const ms = remaining()
    onTick(ms / full, Math.ceil(ms / 1000))
    if (ms > 0) return
    pause()
    onEnd()
  }
  function resume() {
    if (startedAt !== null) return
    startedAt = now()
    timer = every(tick, TICK_MS)
    tick()
  }
  function restart() {
    pause()
    left = full
    resume()
  }
  // A throttled interval may not have delivered its last tick. Take the
  // timestamp before a network lookup so only thinking time counts.
  function submit() {
    if (startedAt !== null && remaining() === 0) {
      tick()
      return false
    }
    pause()
    return left > 0
  }
  return { pause, resume, restart, submit }
}

/** Stands in for the clock in peace mode, where time never runs out. */
export const NO_CLOCK = { pause() {}, resume() {}, restart() {}, submit: () => true }
