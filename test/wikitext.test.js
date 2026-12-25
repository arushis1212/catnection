import test from 'node:test'
import assert from 'node:assert/strict'
import { extractLinks, normalizeTitle } from '../src/wikitext.js'

const only = (text) => extractLinks(text)[0]

test('normalizes underscores, anchors and first letter', () => {
  assert.equal(normalizeTitle('green_tea#History'), 'Green tea')
})

test('returns the sentence around a piped link', () => {
  const link = only("First one. '''Matcha''' is a powder of [[green tea|tea leaves]] from Japan. Last one.")
  const { cost, ...shown } = link
  assert.ok(cost > 0)
  assert.deepEqual(shown, {
    target: 'Green tea', before: 'Matcha is a powder of ', label: 'tea leaves', after: ' from Japan.',
  })
})

test('shows other links in the sentence as plain text', () => {
  assert.equal(extractLinks('[[Zen]] monks drank [[tea]] daily.')[1].before, 'Zen monks drank ')
})

test('does not split sentences on initials or abbreviations', () => {
  const link = only('President John F. Kennedy met Dr. Smith of the U.S. Navy in [[Berlin]].')
  assert.equal(link.before, 'President John F. Kennedy met Dr. Smith of the U.S. Navy in ')
})

test('ignores refs, nested templates, files, tables and comments', () => {
  const text = `{{Infobox|a={{b|[[Bad1]]}}}}<!-- [[Bad2]] -->
[[File:x.jpg|thumb|A [[Bad3]] caption]]
{| class="x"
| [[Bad4]]
|}
Real [[Good]] text<ref name="q">[[Bad5]]</ref><ref name="z" /> here.`
  assert.deepEqual(extractLinks(text).map((l) => l.target), ['Good'])
})

test('stops at reference-style sections', () => {
  assert.deepEqual(extractLinks('A [[One]].\n== See also ==\n* [[Two]]').map((l) => l.target), ['One'])
})

test('ignores links to other namespaces and languages', () => {
  assert.deepEqual(extractLinks('[[wikt:tea]] [[:ja:x]] [[Category:Y]] [[#Top]] [[Star Trek: Picard]]').map((l) => l.target), ['Star Trek: Picard'])
})

test('shortens very long sentences around the link', () => {
  const link = only(`${'word '.repeat(100)}[[Tea]]${' word'.repeat(100)}.`)
  assert.ok(link.before.startsWith('…') && link.after.endsWith('…'))
  assert.ok((link.before + link.after).length < 330)
})

test('keeps the word ending that follows a link', () => {
  assert.equal(only('Many [[parameter]]s exist.').label, 'parameters')
})

test('drops brackets left empty by pronunciation templates', () => {
  assert.equal(only('Pad thai ({{IPA|x}} or {{IPA|y}}; {{lang-th|z}}, ISO: phat) is [[Thai cuisine|Thai]].').before, 'Pad thai is ')
})

test('keeps links whose names contain sentence punctuation', () => {
  for (const name of ['J. K. Rowling', 'Dr. Seuss', 'St. Louis', 'Yahoo! Answers']) {
    assert.equal(only(`She admired [[${name}]] greatly.`)?.target, name)
  }
})

test('survives malformed or file-heavy markup quickly', () => {
  assert.deepEqual(extractLinks('<!-- '.repeat(60000)), [])
  assert.equal(extractLinks(`${'[[File:a.jpg|x]] '.repeat(20000)}[[Tea]]`).length, 1)
})
