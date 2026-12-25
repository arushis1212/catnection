import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const MAX_PICTURE_BYTES = 300_000
const read = (path) => readFileSync(new URL(path, import.meta.url))
const page = read('../index.html').toString()
const tag = (name) => page.match(new RegExp(`<meta property="${name}" content="([^"]*)"`))?.[1]

/** Reads the width and height from a JPEG's frame header. */
function jpegSize(bytes) {
  for (let i = 2; i < bytes.length; i += 2 + bytes.readUInt16BE(i + 2)) {
    const marker = bytes[i + 1]
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isFrame) return { width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) }
  }
  return null
}

test('the link picture is a full web address for a file in the site', () => {
  const address = new URL(tag('og:image'))
  assert.equal(address.protocol, 'https:')
  const picture = read(`..${address.pathname}`)
  assert.deepEqual(jpegSize(picture), { width: Number(tag('og:image:width')), height: Number(tag('og:image:height')) })
  assert.ok(picture.length < MAX_PICTURE_BYTES, 'some apps ignore bigger pictures')
})

test('a shared challenge keeps its own address', () => {
  assert.ok(tag('og:title'))
  assert.equal(tag('og:url'), undefined)
})

test('the title still reads well in apps that drop the name in front, as iMessage does', () => {
  assert.match(tag('og:title'), /^Catnection: \p{Lu}/u)
})
