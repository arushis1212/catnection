import { el } from './dom.js'

const KITTENS = ['cream', 'ginger', 'grey']
const MOODS = ['awake', 'happy', 'asleep']

/** Real sizes, so the browser saves the right space before a picture arrives. */
const SIZES = {
  'kitten-cream-awake': [251, 340], 'kitten-cream-asleep': [320, 267],
  'kitten-ginger-awake': [247, 340], 'kitten-ginger-asleep': [320, 263],
  'kitten-grey-awake': [255, 340], 'kitten-grey-asleep': [320, 262],
  'basket-awake': [520, 488], 'basket-happy': [520, 491], 'basket-asleep': [520, 392],
  clothespin: [79, 220], bow: [240, 166],
}

function picture(name, className) {
  const [width, height] = SIZES[name]
  return el('img', { src: `art/${name}.webp`, width, height, alt: '', class: className, draggable: 'false' })
}

export const drawKitten = (i, mood) => picture(`kitten-${KITTENS[i % KITTENS.length]}-${mood}`, `kitten ${mood}`)
export const drawBasket = (mood) => picture(`basket-${mood}`, `basket ${mood}`)
export const drawClothespin = () => picture('clothespin', 'pin')
export const drawBow = () => picture('bow', 'bow')

/** Fetches the other moods early, so a kitten never blinks out when it falls asleep. */
export function preloadMoods() {
  const names = [...MOODS.map((mood) => `basket-${mood}`), ...KITTENS.map((name) => `kitten-${name}-asleep`)]
  for (const name of names) new Image().src = `art/${name}.webp`
}
