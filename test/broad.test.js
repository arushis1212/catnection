import test from 'node:test'
import assert from 'node:assert/strict'
import { isTooBroad, whyTooBroad } from '../src/broad.js'
import { PAIRS } from '../src/daily.js'

test('countries, states, big cities and oceans are places', () => {
  const places = ['Vietnam', 'China', 'Bosnia and Herzegovina', 'Ivory Coast', 'Myanmar', 'The Gambia', 'Georgia (country)', 'Turkey',
    'Democratic Republic of the Congo', 'Palestine', 'Israel', 'Ohio', 'Washington (state)', 'Boston', 'Kyoto', 'Pacific Ocean']
  for (const title of places) assert.equal(whyTooBroad(title), 'place', title)
})

test('years, months and centuries are dates', () => {
  for (const title of ['1963', '1960s', '44 BC', '20th century', 'November 22', '2024 in film']) assert.equal(whyTooBroad(title), 'date', title)
})

test('peoples and faiths are treated as broad topics, never as something banned', () => {
  for (const title of ['Jews', 'Muslims', 'African Americans', 'Christianity', 'Buddhism']) assert.equal(whyTooBroad(title), 'topic', title)
})

test('sad subjects get their own gentle answer', () => {
  for (const title of ['Suicide', 'The Holocaust', 'Murder']) assert.equal(whyTooBroad(title), 'sad', title)
})

test('ordinary stops are fine, including small towns', () => {
  const fine = ['Quincy, Massachusetts', 'Dunkin\' Donuts', 'Salzburg', 'Zen', 'Boston Tea Party', 'Boston Red Sox', 'Vietnam War', 'China Doll', 'Paris Hilton']
  for (const title of fine) assert.equal(whyTooBroad(title), null, title)
})

test('no daily pair starts or ends somewhere the game would refuse', () => {
  assert.deepEqual(PAIRS.flat().filter(isTooBroad), [])
})

test('things that turn up in every article are too broad', () => {
  for (const title of ['Time', 'Year', 'World', 'Day', 'City', 'Number', 'Life']) assert.equal(whyTooBroad(title), 'topic', title)
})
