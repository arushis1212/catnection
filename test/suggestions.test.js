import test from 'node:test'
import assert from 'node:assert/strict'
import { attachSuggestions } from '../src/suggestions.js'

// Exercise the real event handlers with a local suggestion and a separately
// controlled, slower response from the spelling service.
class Control extends EventTarget {
  children = []
  append(text) { this.textContent = text }
  setAttribute(key, value) { this[key] = value }
  removeAttribute(key) { delete this[key] }
  replaceChildren(...items) { this.children = items }
  focus() { this.focused = true }
  send(name, props = {}) {
    const event = Object.assign(new Event(name, { cancelable: true }), props)
    this.dispatchEvent(event)
    return event.defaultPrevented
  }
}

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const controller = new AbortController()
  globalThis.document = { createElement: () => new Control() }
  t.after(() => { controller.abort(); delete globalThis.document })
  const input = new Control(), list = new Control()
  const requests = []
  attachSuggestions(input, list, {
    signal: controller.signal,
    context: () => [{ target: 'Pineapple', label: 'pineapple' }],
    played: () => [],
    lookup: () => new Promise(resolve => requests.push(resolve)),
  })
  function type(value, isComposing = false) {
    input.value = value
    input.send('input', { isComposing })
    t.mock.timers.tick(200)
  }
  return { input, list, requests, type }
}

test('a late lookup cannot replace a suggestion while a finger is pressing it', async t => {
  const { input, list, type, requests } = setup(t)
  type('pine')
  const option = list.children[0]
  assert.ok(option.send('pointerdown', { button: 0, pointerType: 'touch' }))
  requests[0](['Pine'])
  await Promise.resolve()
  assert.equal(list.children[0], option)
  option.send('click')
  assert.equal(input.value, 'Pineapple')
  assert.ok(input.focused && list.hidden)
})

test('Escape dismisses a pending lookup before any suggestions appear', async t => {
  const { input, list, type, requests } = setup(t)
  type('mil')
  assert.ok(list.hidden)
  input.send('keydown', { key: 'Escape' })
  requests[0](['Milk'])
  await Promise.resolve()
  assert.ok(list.hidden)
  assert.equal(input.value, 'mil')
})

test('IME composition never submits intermediate text to the suggestion service', t => {
  const { input, list, type, requests } = setup(t)
  type('pi', true)
  type('pine', true)
  assert.ok(list.hidden)
  assert.equal(requests.length, 0)
  input.send('compositionend')
  t.mock.timers.tick(200)
  assert.equal(requests.length, 1)
  assert.equal(list.children[0].textContent, 'Pineapple')
})

test('keyboard selection survives a late reply and Enter only fills the field', async t => {
  const { input, list, type, requests } = setup(t)
  type('pine')
  assert.ok(input.send('keydown', { key: 'ArrowDown' }))
  assert.equal(input['aria-activedescendant'], list.children[0].id)
  requests[0](['Pine'])
  await Promise.resolve()
  assert.ok(input.send('keydown', { key: 'Enter' }))
  assert.equal(input.value, 'Pineapple')
  assert.equal(input['aria-expanded'], 'false')
  assert.equal(input['aria-activedescendant'], undefined)
  assert.equal(input.send('keydown', { key: 'Enter' }), false)
})
