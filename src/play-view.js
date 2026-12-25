import { createClock } from './clock.js'
import { el } from './dom.js'
import { MAX_LIVES, MAX_STOPS, addMiss, addStop, arrive, canTakeBack, degreesText, scoreOf, shareText, takeBack } from './game.js'
import { drawLine, drawLives } from './line-view.js'
import { tierFor } from './points.js'
import { createReferee } from './referee.js'
import { drawSteps } from './steps-view.js'
import { button, clearBoard, say, showMood, ui } from './ui.js'

const TYPING_PAUSE_MS = 180
const SECONDS_PER_STOP = 45
const HURRY_SECONDS = 10
const REFUSALS = {
  place: 'Countries, states and big cities are off limits, because they connect to everything. Think smaller!',
  date: 'Dates are off limits, because they connect to everything. Think smaller!',
  topic: 'That’s a bit too broad. Try something more specific.',
  sad: 'Let’s keep this one cheerful. Try something else.',
}

const photosLeft = (label, left) => `${label}. ${left} ${left === 1 ? 'photo' : 'photos'} left.`

/** Shows a new game before its photos arrive, so nothing moves when they do. */
export function layTable(label) {
  drawLives(ui.lives, MAX_LIVES, MAX_LIVES)
  showMood('awake')
  ui.tag.textContent = photosLeft(label, MAX_STOPS)
  ui.start.disabled = true
  ui.ready.hidden = false
}

/**
 * Runs one game. `options` has the label shown above the line, the link to
 * share, an onChange hook that saves the game and says whether it counts (it does not
 * if the day ended in another tab), an onStep hook that hears "started", "won", "lost"
 * and "shared", and what to offer when it is over.
 */
export function playGame(wiki, firstGame, { label, url, isResumed = false, onChange, onStep, endNote, onAnswer, onNext }) {
  let game = firstGame
  let isBusy = false
  let hasStarted = false
  let hasBegun = isResumed
  let typing = 0
  const judge = createReferee(wiki)
  const listeners = new AbortController()
  const { signal } = listeners
  const clock = createClock({
    seconds: SECONDS_PER_STOP,
    onTick: (share, seconds) => {
      document.documentElement.style.setProperty('--left', share)
      const isHurrying = seconds <= HURRY_SECONDS
      // Announced once, as this runs many times a second.
      if (isHurrying !== ui.clock.classList.contains('hurry')) {
        ui.clock.classList.toggle('hurry', isHurrying)
        ui.hurry.textContent = isHurrying ? `${HURRY_SECONDS} seconds left` : ''
      }
      ui.seconds.textContent = seconds
    },
    onEnd: runOut,
  })

  const titles = () => [game.from.title, ...game.stops.map((s) => s.title), game.to.title]
  const here = () => game.stops.at(-1)?.title ?? game.from.title

  function hang(newest = -1) {
    const gap = game.status === 'playing' ? [{ title: 'Your next stop', kind: isBusy ? 'empty busy' : 'empty' }] : []
    const cards = [{ ...game.from, kind: 'end' }, ...game.stops, ...gap, { ...game.to, kind: 'end' }]
    drawLine(ui.line, cards, { newest, focus: newest >= 0 ? newest : game.stops.length + (gap.length ? 1 : 0) })
  }

  function show(newest) {
    const isOver = game.status !== 'playing'
    drawLives(ui.lives, game.lives, MAX_LIVES)
    showMood(isOver ? (game.status === 'won' ? 'happy' : 'asleep') : 'awake')
    hang(newest)
    ui.tag.textContent = isOver ? label : photosLeft(label, MAX_STOPS - game.stops.length)
    ui.ask.textContent = `What’s connected to ${here()}?`
    ui.ready.hidden = isOver || hasStarted
    ui.guess.hidden = isOver || !hasStarted
    ui.clock.hidden = isOver || !hasStarted
    ui.tools.hidden = isOver || !hasStarted || !game.stops.length
    ui.undo.disabled = !canTakeBack(game)
    drawSteps(ui.steps, titles(), [...game.stops.map((s) => s.leg), ...(game.arrival ? [game.arrival] : [])])
    if (isOver) showEnding()
  }

  function showEnding() {
    const hasWon = game.status === 'won'
    const headline = hasWon
      ? [el('div', { class: 'score' }, String(scoreOf(game))), el('h2', {}, `points in ${degreesText(game.stops.length + 1)}`)]
      : [el('h2', {}, game.lives ? 'You ran out of photos' : 'All your kittens fell asleep')]
    ui.done.replaceChildren(...headline, el('p', {}, endNote(game)), el('div', { class: 'row small' },
      button('Share', share, true), button('Show other routes', onAnswer), button('Play a random one', onNext)))
    ui.done.hidden = false
  }

  async function share() {
    const text = shareText(game, label, url)
    try {
      const hasShareSheet = navigator.share && matchMedia('(pointer: coarse)').matches
      if (hasShareSheet) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        say('Copied. Go brag.')
      }
      onStep('shared')
    } catch (error) {
      if (error.name === 'AbortError') return
      console.error(error)
      say('Couldn’t copy that. Your browser blocked it.', true)
    }
  }

  /** Puts the sun back at the top of the sky. */
  const raiseSun = () => document.documentElement.style.setProperty('--left', 1)

  /** Puts the keyboard where the player needs it next. */
  function focusNext() {
    const waiting = hasStarted ? ui.stop : ui.start
    const next = game.status === 'playing' ? waiting : ui.done
    next.focus({ preventScroll: true })
  }

  function begin() {
    // Saving straight away marks the day as begun, so a reload is not counted as a new start.
    if (!hasBegun && onChange(game)) onStep('started')
    hasBegun = true
    hasStarted = true
    say('')
    show()
    clock.restart()
    focusNext()
  }

  /** Waits for Start again, so walking away costs one kitten and not all three. */
  function runOut() {
    say(`Time’s up! ${game.lives > 1 ? 'A kitten nodded off.' : 'That was your last kitten.'}`, true)
    hasStarted = false
    update(addMiss(game))
    focusNext()
  }

  /** Saves before drawing, because the ending shows the updated streak. */
  function update(next, newest) {
    game = next
    const doesCount = onChange(game)
    show(newest)
    if (game.status === 'playing' && hasStarted) clock.restart()
    else clock.pause()
    if (game.status === 'won') raiseSun()
    if (doesCount && game.status !== 'playing') onStep(game.status)
  }

  function apply(call) {
    if (call.kind === 'repeat') {
      hang()
      return say(`${call.title} is already on the line.`)
    }
    if (call.kind === 'refused') {
      hang()
      return say(REFUSALS[call.reason], true)
    }
    if (call.kind === 'unsure') {
      hang()
      ui.stop.value = call.title
      return say(`Did you mean ${call.title}? Press Peg it again if so.`)
    }
    if (call.kind === 'miss') {
      say(`Wikipedia doesn’t connect ${call.title} and ${call.here}. ${game.lives > 1 ? 'A kitten nodded off.' : 'That was your last kitten.'}`, true)
      return update(addMiss(game))
    }
    if (call.kind === 'arrival') {
      say(`${call.title} it is. You made it!`)
      return update(arrive(game, call.arrival))
    }
    const { title, points } = call.stop
    say(call.arrival ? `${title} connects to ${game.to.title}. You made it!` : `${tierFor(points).name}: ${title} is worth ${points}.`)
    update(addStop(game, call.stop, call.arrival), game.stops.length + 1)
  }

  async function guess(event) {
    event.preventDefault()
    const text = ui.stop.value.trim()
    if (!text || isBusy || game.status !== 'playing') return
    isBusy = true
    clock.pause()
    ui.peg.disabled = true
    ui.undo.disabled = true
    say('Asking Wikipedia…')
    hang()
    try {
      const call = await judge(game, text)
      if (signal.aborted) return
      isBusy = false
      apply(call)
      if (call.kind !== 'unsure') ui.stop.value = ''
      ui.ideas.replaceChildren()
    } catch (error) {
      if (signal.aborted) return
      console.error(error)
      isBusy = false
      hang()
      say(error.message, true)
    } finally {
      if (!signal.aborted) {
        ui.peg.disabled = false
        ui.undo.disabled = !canTakeBack(game)
        if (game.status === 'playing') clock.resume()
        focusNext()
      }
    }
  }

  function offerIdeas() {
    clearTimeout(typing)
    const text = ui.stop.value.trim()
    if (text.length < 2) return
    typing = setTimeout(async () => {
      try {
        const names = await wiki.suggest(text)
        if (!signal.aborted && ui.stop.value.trim() === text) ui.ideas.replaceChildren(...names.map((value) => el('option', { value })))
      } catch (error) {
        console.warn('No suggestions this time', error)
      }
    }, TYPING_PAUSE_MS)
  }

  function undo() {
    if (isBusy) return
    say('Down it comes.')
    update(takeBack(game))
  }

  clearBoard()
  ui.stop.value = ''
  ui.peg.disabled = false
  ui.start.disabled = false
  ui.title.textContent = `Get from ${game.from.title} to ${game.to.title}`
  ui.start.addEventListener('click', begin, { signal })
  ui.guess.addEventListener('submit', guess, { signal })
  ui.stop.addEventListener('input', offerIdeas, { signal })
  ui.undo.addEventListener('click', undo, { signal })
  show()

  return { redraw: () => hang(), stop: () => { clearTimeout(typing); clock.pause(); raiseSun(); listeners.abort() } }
}
