const TICK_MS = 100
const CLARIFY_MS = 5000

// A network failure or unresolved meaning leaves the player with work
// to do. Share the same grace period as a clarification, once per turn.
export function needsRetryTime(call) {
  return !call || call.kind === 'choose' || call.kind === 'unsure' ||
    (call.kind === 'refused' && ['ambiguous', 'uncertain'].includes(call.reason))
}

/**
 * A countdown that can be paused. It measures real time instead of counting
 * ticks, so a slow or hidden tab cannot stretch it.
 */
export function createClock({ seconds, onTick, onEnd, now = () => performance.now(), every = setInterval, cancel = clearInterval }) {
  const full = seconds * 1000
  let left = full
  let startedAt = null
  let timer = null
  let grantedTime = false

  const remaining = () => Math.max(0, startedAt === null ? left : left - (now() - startedAt))
  function pause() {
    // Once the player makes another move the initial reading time is over.
    left = Math.min(full, remaining())
    startedAt = null
    cancel(timer)
  }
  function tick() {
    if (startedAt === null) return
    const ms = Math.min(full, remaining())
    onTick(ms / full, Math.ceil(ms / 1000))
    if (ms > 0) return
    pause()
    onEnd()
  }
  function resume({ clarifying = false } = {}) {
    if (startedAt !== null || left <= 0) return
    // A late answer can need a second tap to identify the article. Give
    // enough time to read the choices, without allowing repeated refills.
    if (clarifying && !grantedTime && left < CLARIFY_MS) {
      left = Math.min(full, CLARIFY_MS)
      grantedTime = true
    }
    startedAt = now()
    timer = every(tick, TICK_MS)
    tick()
  }
  function restart(readingMs = 0) {
    pause()
    grantedTime = false
    // Include the grace period in elapsed time. A throttled browser must
    // not start a new 45-second countdown when a hidden tab wakes up.
    left = full + readingMs
    resume()
  }
  // A throttled interval may not have delivered its last tick. Take the
  // timestamp before a network lookup so only thinking time counts.
  function submit() {
    if (startedAt === null) return false
    // Take a single timestamp. A second read across the deadline could
    // otherwise stop a zeroed clock without ever charging the timeout.
    pause()
    if (left > 0) return true
    onTick(0, 0)
    onEnd()
    return false
  }
  return { pause, resume, restart, submit }
}

/** Stands in for the clock in peace mode, where time never runs out. */
export const NO_CLOCK = { pause() {}, resume() {}, restart() {}, submit: () => true }
