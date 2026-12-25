import { el } from './dom.js'

const KITTENS = ['cream', 'ginger', 'grey']
const MOODS = ['awake', 'happy', 'asleep']

const picture = (name, className) => el('img', { src: `art/${name}.webp`, alt: '', class: className, draggable: 'false' })

export const drawKitten = (i, mood) => picture(`kitten-${KITTENS[i % KITTENS.length]}-${mood}`, `kitten ${mood}`)
export const drawBasket = (mood) => picture(`basket-${mood}`, `basket ${mood}`)
export const drawClothespin = () => picture('clothespin', 'pin')
export const drawBow = () => picture('bow', 'bow')

/** Fetches the other moods early, so a kitten never blinks out when it falls asleep. */
export function preloadMoods() {
  const names = [...MOODS.map((mood) => `basket-${mood}`), ...KITTENS.map((name) => `kitten-${name}-asleep`)]
  for (const name of names) new Image().src = `art/${name}.webp`
}
