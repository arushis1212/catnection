import { el } from './dom.js'

const articleUrl = ({ article, wikiquote }) =>
  `https://en.${wikiquote ? 'wikiquote' : 'wikipedia'}.org/wiki/${encodeURIComponent(article.replace(/ /g, '_'))}`
const passage = ({ before, label, after }) => el('p', {}, before, el('mark', {}, label), after)

/** Lists each hop with the sentence that proves it. A long line reads better with the newest on top. */
export function drawSteps(root, titles, legs, { isNewestFirst = false } = {}) {
  const steps = legs.map((leg, i) => el('li', {},
    el('h3', {}, `${titles[i]} → ${titles[i + 1]}`),
    passage(leg),
    ...(leg.related ? [passage(leg.related)] : []),
    el('small', {}, leg.wikiquote ? 'From Wikiquote · ' : 'From ', el('a', { href: articleUrl(leg), target: '_blank', rel: 'noopener' }, leg.article))))
  root.replaceChildren(...(isNewestFirst ? [...steps].reverse() : steps))
}
