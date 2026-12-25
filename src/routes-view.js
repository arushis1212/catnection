import { degreesText } from './game.js'
import { drawLine } from './line-view.js'
import { connect } from './search.js'
import { drawSteps } from './steps-view.js'
import { button, clearLives, clearBoard, say, ui } from './ui.js'

/** Finds routes between two things and hangs them up, one at a time. */
export function showRoutes(wiki, from, to, { onPlay }) {
  let isStopped = false
  let cards = [{ title: from, kind: 'end' }, { title: 'Looking', kind: 'empty busy' }, { title: to, kind: 'end' }]

  function pick({ routes, about }, index) {
    const { stops, legs } = routes[index]
    const names = stops.map((s) => about.get(s).title)
    cards = stops.map((s, i) => ({ ...about.get(s), kind: i === 0 || i === stops.length - 1 ? 'end' : '' }))
    ui.title.textContent = `${names[0]} and ${names.at(-1)} are ${degreesText(legs.length)} apart`
    ui.tag.textContent = routes.length > 1 ? `Route ${index + 1} of ${routes.length}` : ''
    drawLine(ui.line, cards, { focus: 0 })
    drawSteps(ui.steps, names, legs)
    const next = (index + 1) % routes.length
    ui.done.replaceChildren(Object.assign(document.createElement('div'), { className: 'row small' }))
    ui.done.firstChild.append(
      button('Play this pair', onPlay, true),
      ...(routes.length > 1 ? [button('Next route', () => pick({ routes, about }, next))] : []),
      button('Look for others', run))
    ui.done.hidden = false
  }

  async function run() {
    clearBoard()
    ui.title.textContent = `What connects ${from} and ${to}?`
    say('Reading about 120 Wikipedia articles…')
    drawLine(ui.line, cards.length === 3 && cards[1].kind === 'empty busy' ? cards : [cards[0], { title: 'Looking', kind: 'empty busy' }, cards.at(-1)])
    try {
      const found = await connect(wiki, from, to)
      if (isStopped) return
      say('')
      pick(found, 0)
    } catch (error) {
      if (isStopped) return
      console.error(error)
      say(error.message, true)
      ui.done.replaceChildren(button('Try again', run, true))
      ui.done.hidden = false
    }
  }

  clearLives()
  run()
  return { redraw: () => drawLine(ui.line, cards), stop: () => { isStopped = true } }
}
