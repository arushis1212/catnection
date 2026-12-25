// Counts visits and results with Vercel Web Analytics. It sets no cookies, and only the
// short names passed to count() are sent, so analytics never sees what people type.
// Not called analytics.js: ad blockers stop files with that name, and the game with them.

const SCRIPT = '/_vercel/insights/script.js'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/** Loads the counter on the real site. Steps counted before it arrives wait in a queue. */
export function startCounting() {
  if (LOCAL_HOSTS.has(location.hostname)) return
  window.va = window.va ?? ((...step) => { window.vaq = [...(window.vaq ?? []), step] })
  const script = document.createElement('script')
  script.src = SCRIPT
  script.defer = true
  // Its automatic counting would send the full address, including the two things being connected.
  script.dataset.disableAutoTrack = '1'
  document.head.append(script)
}

/**
 * Counts one step, such as "/daily/won". Vercel lists it as if it were a page,
 * which is how the free plan can show results as well as visits.
 */
export const count = (path) => window.va?.('pageview', { path, route: path })
