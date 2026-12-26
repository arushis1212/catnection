import { practice } from './practice.js'
import { examples } from './examples.js'
import { isTooBroad } from './broad.js'
import { MAX_STOPS } from './game.js'
import { alternates } from './alternates.js'
import { EVERYDAY_WORDS } from './everyday-words.js'

const FIRST_DAY = Date.UTC(2026, 11, 24)
const DAY_MS = 86_400_000

// Keep dates independent of the order of post-game examples. The first four
// dates are unchanged. Space repeat subjects and alternate longer routes
// with quicker rounds. See the calendar checks in practice.test.js.
export const PAIRS = [
  ['John F. Kennedy', 'Matcha'], ['Shrek', 'Roman Empire'], ['Taylor Swift', 'Black hole'],
  ['Crocs', 'Napoleon'], ['Rihanna', 'Penguin'], ['Pad thai', 'Tetris'],
  ['Violin', 'Hip-hop'], ['Lego', 'Titanic'], ['IKEA', 'Vikings'],
  ['Octopus', 'Leonardo da Vinci'], ['Roomba', 'William Shakespeare'], ['Croissant', 'Nachos'],
  ['Flamingo', 'Wi-Fi'], ['Barbie', 'Crocs'], ['Rihanna', 'Black hole'],
  ['Capybara', 'Garfield'], ['Karaoke', 'Titanic'], ['Marie Curie', 'Pizza'],
  ['Beyoncé', 'Moon'], ['Banana', 'Isaac Newton'], ['Roomba', 'Shrek'],
  ['Dinosaur', 'Lipstick'], ['Bubble wrap', 'Genghis Khan'], ['Frida Kahlo', 'Nintendo'],
  ['Crocs', 'Pickleball'], ['Barbie', 'Mount Everest'], ['Capybara', 'Titanic'],
  ['Croissant', 'Bruce Lee'], ['Stonehenge', 'Nachos'], ['SpongeBob SquarePants', 'Isaac Newton'],
  ['Skateboarding', 'Vincent van Gogh'], ['Marie Curie', 'Moon'], ['Garfield', 'NASA'],
  ['Doughnut', 'Hot dog'], ['Godzilla', 'Avocado'], ['Karaoke', 'Wolfgang Amadeus Mozart'],
  ['Tea', 'Titanic'], ['Cactus', 'Frida Kahlo'], ['Octopus', 'Penguin'],
  ['Electricity', 'Taylor Swift'], ['Pad thai', 'Pizza'], ['Piano', 'Wi-Fi'],
  ['Pickleball', 'Cleopatra'], ['Flamingo', 'NASA'], ['Garfield', 'Penicillin'],
  ['Snowflake', 'Electrolysis'], ['Rihanna', 'Titanic'], ['Rain', 'Avocado'],
  ['Dolly Parton', 'Sourdough'], ['Nintendo', 'Vincent van Gogh'], ['Coffee', 'Matcha'],
  ['Bubble tea', 'Vikings'], ['Hot dog', 'Leonardo da Vinci'], ['Lego', 'Joan of Arc'],
  ['Shrek', 'SpongeBob SquarePants'], ['Taylor Swift', 'Titanic'], ['Octopus', 'Hip-hop'],
  ['IKEA', 'Wolfgang Amadeus Mozart'], ['Guitar', 'Ballet'], ['Capybara', 'NASA'],
  ['Flamingo', 'Vincent van Gogh'], ['Mushroom', 'Penicillin'], ['Stonehenge', 'Frida Kahlo'],
  ['Axolotl', 'Costco'], ['Garfield', 'Barbie'], ['Titanic', 'Mount Everest'],
]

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

// Order matters because the finish test is stricter. Do not offer a
// detour unless a second playtested path fits in the same round.
const paths = new Map()
for (const line of [...examples, ...practice, ...alternates]) {
  const size = line.length - 2
  if (size < 1 || size > MAX_STOPS || new Set(line).size !== line.length || line.slice(1, -1).some(isTooBroad)) continue
  const key = line[0] + '|' + line.at(-1)
  if (!paths.has(key)) paths.set(key, [])
  const routes = paths.get(key)
  if (!routes.some(r => r.join('|') === line.join('|'))) routes.push(line)
}

export const routesFor = (from, to) => paths.get(from + '|' + to) ?? []

export function challengeFor(from, to) {
  const routes = routesFor(from, to).slice().sort((a, b) => a.length - b.length || a[1].length - b[1].length)
  if (!routes.length) return { photoLimit: 4 }
  const shortest = routes[0].length - 2
  for (const route of routes) {
    if (route.length > 4) break
    for (const word of route.slice(1, -1)) {
      const common = EVERYDAY_WORDS.has(word.toLowerCase())
      if (!common && !(route.length === 3 && /^[A-Z][a-z]+(?: [a-z]+)?$/.test(word))) continue
      if (routes.some(r => r.length <= 5 && !r.includes(word))) return { photoLimit: 3, offLimits: word }
    }
  }
  return { photoLimit: Math.max(2, shortest) }
}
