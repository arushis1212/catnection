import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutMap } from '../src/layout.js'

const routes = [{ stops: ['A', 'M', 'B'] }, { stops: ['A', 'P', 'Q', 'B'] }, { stops: ['A', 'X', 'B'] }]

for (const [name, width] of [['wide', 1100], ['narrow', 343]]) {
  test(`${name}: every stop is inside the map and none overlap`, () => {
    const map = layoutMap(routes, width)
    const dots = [map.start, map.end, ...map.lines.flatMap((l) => l.stations)]
    for (const d of dots) assert.ok(d.x > 0 && d.x < width && d.y > 0 && d.y < map.height)
    assert.equal(new Set(dots.map((d) => `${d.x},${d.y}`)).size, dots.length)
  })
}

test('narrow maps run downwards and wide maps run across', () => {
  assert.equal(layoutMap(routes, 343).isVertical, true)
  assert.equal(layoutMap(routes, 1100).isVertical, false)
})

test('a direct route is a line with no middle stations', () => {
  assert.deepEqual(layoutMap([{ stops: ['A', 'B'] }], 1100).lines[0].stations, [])
})

test('stations never sit on a bend, even with three stops at the narrowest wide size', () => {
  const long = ['a', 'b', 'c'].map((k) => ({ stops: ['A', `${k}1`, `${k}2`, `${k}3`, 'B'] }))
  const map = layoutMap(long, 860)
  for (const line of map.lines.slice(1)) {
    const [, , bendIn, bendOut] = line.path.match(/[\d.]+ [\d.]+/g).map((p) => Number(p.split(' ')[0]))
    for (const s of line.stations) assert.ok(s.x >= bendIn && s.x <= bendOut)
  }
})
