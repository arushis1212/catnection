import { el } from './dom.js'

const articleUrl = ({ article, wikiquote, wikidata }) => /^Q\d+#P\d+$/.test(wikidata)
  ? `https://www.wikidata.org/wiki/${wikidata}` :
  `https://en.${wikiquote ? 'wikiquote' : 'wikipedia'}.org/wiki/${encodeURIComponent(article.replace(/ /g, '_'))}`
const passage = ({ before, label, after }) => el('p', {}, before, el('mark', {}, label), after)
const credit = leg => el('small', {}, leg.wikiquote ? 'From Wikiquote · ' : leg.wikidata ? 'From Wikidata · ' : 'From ',
  el('a', { href: articleUrl(leg), target: '_blank', rel: 'noopener' }, leg.article))

/** Lists each hop with the sentence that proves it. A long line reads better with the newest on top. */
export function drawSteps(root, titles, legs, { isNewestFirst = false } = {}) {
  const steps = legs.map((leg, i) => el('li', {},
    el('h3', {}, `${titles[i]} → ${titles[i + 1]}`),
    passage(leg),
    ...(leg.related?.article ? [credit(leg)] : []),
    ...(leg.related ? [passage(leg.related)] : []),
    credit(leg.related?.article ? leg.related : leg)))
  root.replaceChildren(...(isNewestFirst ? [...steps].reverse() : steps))
}
