import { examples } from './examples.js'
import { practice } from './practice.js'

const FIRST_DAY = Date.UTC(2026, 11, 24)
const DAY_MS = 86_400_000

export const PAIRS = [
  ['John F. Kennedy', 'Matcha'], ['Shrek', 'Roman Empire'], ['Taylor Swift', 'Black hole'], ['Crocs', 'Napoleon'],
  ['Pad thai', 'Tetris'], ['IKEA', 'Wolfgang Amadeus Mozart'], ['Capybara', 'NASA'], ['Garfield', 'Penicillin'],
  ['Dolly Parton', 'Sourdough'], ['Hot dog', 'Leonardo da Vinci'], ['Roomba', 'William Shakespeare'], ['Pickleball', 'Cleopatra'],
  ['Flamingo', 'Wi-Fi'], ['Beyoncé', 'Moon'], ['Axolotl', 'Costco'], ['Bubble wrap', 'Genghis Khan'],
  ['Karaoke', 'Titanic'], ['Marie Curie', 'Pizza'], ['Godzilla', 'Avocado'], ['Barbie', 'Mount Everest'],
  ['SpongeBob SquarePants', 'Isaac Newton'], ['Bubble tea', 'Vikings'], ['Dinosaur', 'Lipstick'], ['Frida Kahlo', 'Nintendo'],
  ['Skateboarding', 'Vincent van Gogh'], ['Octopus', 'Hip-hop'], ['Lego', 'Joan of Arc'], ['Croissant', 'Bruce Lee'],
  ['Stonehenge', 'Nachos'], ['Rihanna', 'Penguin'],
]

// Preserve the original dates. A second solution for a pair is a reveal,
// not a second day on the calendar.
for (const route of examples) {
  const from = route[0], to = route.at(-1)
  if (!PAIRS.some(([a, b]) => a === from && b === to)) PAIRS.push([from, to])
}

/** Day 1 is launch day. Uses the player's own calendar date, like other daily games. */
export const dayNumber = (now = new Date()) =>
  Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - FIRST_DAY) / DAY_MS) + 1

export const pairForDay = (day) => PAIRS[(((day - 1) % PAIRS.length) + PAIRS.length) % PAIRS.length]

// Keep practice separate from the calendar, even if a route is later
// promoted to the daily rotation or supplied in the other direction.
const pairKey = ([from, to]) => [from, to].sort().join('|')
const reserved = new Set(PAIRS.map(pairKey))
export const PRACTICE_PAIRS = practice.map(route => [route[0], route.at(-1)]).filter(pair => {
  const key = pairKey(pair)
  if (reserved.has(key)) return false
  reserved.add(key)
  return true
})
