import { attachSuggestions } from './suggestions.js'
import { canNudge, goalPrompt, nudge } from './nudge.js'
import { compareLink, recap } from './recap.js'
import { challengeFor } from './daily.js'
import { NO_CLOCK, createClock, needsRetryTime } from './clock.js'
import { el } from './dom.js'
import { MAX_LIVES, addMiss, addStop, arrive, canTakeBack, degreesText, lineOf, photosLeft, rematchResult, scoreOf, shareText, takeBack } from './game.js'
import { drawLine, drawLives } from './line-view.js'
import { tierFor } from './points.js'
import { createReferee } from './referee.js'
import { drawSteps } from './steps-view.js'
import { button, clearBoard, say, showMood, ui } from './ui.js'

const SECONDS_PER_STOP = 45
const READING_MS = 2500
const HURRY_SECONDS = 10
const REFUSALS = {
  place: 'Countries, states and big cities are off limits, because they connect to everything. Think smaller!',
  date: 'Dates are off limits, because they connect to everything. Think smaller!',
  topic: 'That’s a bit too broad. Try something more specific.',
  sad: 'Let’s keep this one cheerful. Try something else.',
  weak: 'You need a closer connection to finish. Try another stop. Your kittens are safe.',
  uncertain: 'That evidence is unclear. Try another link. Your kittens are safe.',
  ambiguous: 'I couldn’t tell which meaning fits. Try a more specific name. Your kittens are safe.',
}

const photos = (n) => `${n} ${n === 1 ? 'photo' : 'photos'}`

/** What is left in a timed game, or how far a peaceful one has come. */
function progress(label, game) {
  const { isPeaceful, stops, sprint } = game
  if (Number.isFinite(photosLeft(game))) return sprint ? label + ' · Sprint' : label
  if (!isPeaceful && !stops.length) return label
  return stops.length ? `${label}. ${photos(stops.length)} and counting.` : `${label}. No timer, no rush.`
}

function costOfMiss({ isPeaceful, lives }) {
  if (isPeaceful) return 'No harm done. Try something else.'
  return lives > 1 ? 'A kitten nodded off.' : 'That was your last kitten.'
}

/** Shows a new game before its photos arrive, so nothing moves when they do. */
export function layTable(label, isPeaceful = false) {
  drawLives(ui.lives, MAX_LIVES, MAX_LIVES)
  showMood('awake')
  ui.tag.textContent = progress(label, { isPeaceful, stops: [] })
  ui.welcome.textContent = 'Ready?'
  ui.sprint.hidden = false
  ui.terms.textContent = '45 seconds per photo. Three kittens.'
  ui.sprint.textContent = 'Sprint without clues or retakes'
  ui.start.textContent = 'Start'
  ui.sprint.disabled = true
  ui.start.disabled = true
  ui.peace.disabled = true
  ui.ready.hidden = isPeaceful
  if (isPeaceful) say('Hanging up your photos…')
}

/**
 * Runs one game. `options` has the label shown above the line, the link to
 * share, an onChange hook that saves the game and says whether it counts (it does not
 * if the day ended in another tab), an onStep hook that hears "started", "won", "lost"
 * and "shared", an onPeace hook that carries the line on in peace mode, and what to
 * offer when it is over. A peaceful game has no clock, so it needs no Start either.
 */
export function playGame(wiki, firstGame, { label, url, welcome = "Ready?", isResumed = false, onChange, onStep, onPeace, endNote, onAnswer, onNext, onRematch, target = 0 }) {
  let game = isResumed || firstGame.isPeaceful ? firstGame :
    { ...firstGame, ...challengeFor(firstGame.from.title, firstGame.to.title) }
  let isBusy = false
  let hasStarted = firstGame.isPeaceful
  let hasBegun = isResumed
  const judge = createReferee(wiki)
  const listeners = new AbortController()
  const { signal } = listeners
  const clock = firstGame.isPeaceful ? NO_CLOCK : createClock({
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
  const blocked = game.isPeaceful ? null : game.offLimits
  const exclusions = () => blocked ? [blocked, ...titles()] : titles()

  // The clue uses the same page already loaded for spelling and judging.
  // Opening it never edits the guess, resets the clock or changes the score.
  const clue = el('div', { id: 'nudge', role: 'status', hidden: true })
  const help = button('Stuck?', () => {
    if (!clue.hidden) return hideClue()
    const hint = nudge(judge.linksFor(here()), exclusions())
    const question = goalPrompt(game)
    if (isBusy || (!hint && !question)) return
    clue.replaceChildren()
    if (hint) {
      const href = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(here().replace(/ /g, '_'))
      clue.append(el('small', {}, 'Fill in the blank from ',
        el('a', { href, target: '_blank', rel: 'noopener' }, here())), el('p', {}, hint.clue))
    }
    if (question) clue.append(el('small', {}, 'Work backwards from ' + game.to.title), el('p', {}, question))
    clue.hidden = false
    help.textContent = 'Hide clue'
    help.setAttribute('aria-expanded', 'true')
  })
  help.setAttribute('aria-controls', clue.id)
  ui.tools.prepend(help)
  ui.tools.after(clue)
  signal.addEventListener('abort', () => { help.remove(); clue.remove() }, { once: true })

  function hideClue() {
    clue.hidden = true
    help.textContent = 'Stuck?'
    help.setAttribute('aria-expanded', 'false')
  }

  function showTools() {
    const playing = game.status === 'playing' && hasStarted
    help.hidden = !playing || !canNudge(game) || !(goalPrompt(game) || nudge(judge.linksFor(here()), exclusions()))
    ui.tools.hidden = !playing || !(game.stops.length || game.isPeaceful || !help.hidden)
  }

  function prepare() {
    judge.prepare(here()).then(() => { if (!signal.aborted) showTools() })
  }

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
    ui.tag.textContent = isOver ? label : progress(target && hasStarted ? `Beat ${target} points` : label, game)
    if (blocked && !isOver) ui.tag.textContent += ` · Skip ${blocked}`
    const left = photosLeft(game)
    ui.remaining.hidden = !Number.isFinite(left)
    ui.remaining.textContent = left === 1 ? 'Last photo' : Number.isFinite(left) ? photos(left) + ' left' : ''
    ui.remaining.classList.toggle('last', left === 1)
    ui.ask.textContent = left === 1
      ? `What connects ${here()} to ${game.to.title}?`
      : `What’s connected to ${here()}?`
    ui.ready.hidden = isOver || hasStarted
    ui.welcome.textContent = hasBegun ? (game.sprint ? 'Resume your sprint' : 'Ready to continue?') : welcome
    ui.sprint.hidden = hasBegun || target > 0
    ui.start.textContent = hasBegun ? 'Continue' : game.sprint ? 'Start sprint' : 'Start'
    ui.sprint.textContent = game.sprint ? 'Play with clues and retakes' : 'Sprint without clues or retakes'
    const intro = hasBegun ? photos(left) + ' left' : `Reach ${game.to.title} in ${photos(left)} or fewer`
    ui.terms.textContent = Number.isFinite(left)
      ? `${intro}. ${SECONDS_PER_STOP} seconds per photo. ${game.sprint ? 'No clues or retakes.' : 'A miss costs one kitten.'}`
      : `${SECONDS_PER_STOP} seconds per photo. A miss costs one kitten.`
    ui.detour.hidden = !blocked || isOver
    ui.detour.textContent = blocked ? `The cat took “${blocked}”. Find a way around it.` : ''
    ui.guess.hidden = isOver || !hasStarted
    ui.clock.hidden = isOver || !hasStarted || game.isPeaceful
    hideClue()
    showTools()
    ui.undo.hidden = !game.stops.length
    ui.undo.disabled = !canTakeBack(game)
    const legs = [...game.stops.map((s) => s.leg), ...(game.arrival ? [game.arrival] : [])]
    drawSteps(ui.steps, titles(), legs, { isNewestFirst: !isOver })
    if (isOver) showEnding()
  }

  function showEnding() {
    const hasWon = game.status === 'won'
    const headline = hasWon
      ? [el('div', { class: 'score' }, String(scoreOf(game))), el('h2', {}, `points in ${degreesText(game.stops.length + 1)}`)]
      : [el('h2', {}, game.lives ? 'You ran out of photos' : 'All your kittens fell asleep'),
        el('p', {}, 'You can still get there in peace: no timer, no photo limit and no way to lose.')]
    const rescue = hasWon ? [] : [button('Keep going', () => onPeace(game), true)]
    const match = onRematch && rematchResult(game, target)
    const replay = match && match.best < 100
      ? [button(`Beat ${match.best} on this pair`, () => onRematch(!!game.sprint, match.best))] : []
    const comparison = hasWon && compareLink(game, location.origin + location.pathname)
    ui.done.replaceChildren(...headline, el('div', {}, match?.message || endNote(game)), el('div', { class: 'row small' },
      ...rescue, button('Share score', () => share(), hasWon),
      ...(comparison ? [button('Share my route', () => share(comparison))] : [])),
      ...(hasWon ? recap(game, location.hash) : []),
      el('div', { class: 'row small' }, ...replay, button('Show other routes', () => onAnswer(hasWon ? lineOf(game) : undefined)),
        button('Play a random one', onNext)))
    ui.done.hidden = false
  }

  async function share(comparison) {
    const text = comparison
      ? `I connected ${game.from.title} to ${game.to.title}. Play first, then compare our routes!\n${comparison}`
      : shareText(game, label, url)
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
    if (!ui.choices.hidden && ui.choices.firstElementChild) {
      ui.choices.firstElementChild.focus({ preventScroll: true })
      ui.choices.scrollIntoView({ block: 'nearest' })
      return
    }
    const waiting = hasStarted ? ui.stop : ui.start
    const next = game.status === 'playing' ? waiting : ui.done
    next.focus({ preventScroll: true })
  }

  function begin() {
    // Saving straight away marks the day as begun, so a reload is not counted as a new start.
    if (!hasBegun && onChange(game)) onStep('started')
    if (signal.aborted) return
    hasBegun = true
    hasStarted = true
    prepare()
    say('')
    show()
    clock.restart()
    focusNext()
  }

  /** Waits for Start again, so walking away costs one kitten and not all three. */
  function runOut() {
    say(`Time’s up! ${costOfMiss(game)}`, true)
    hasStarted = false
    update(addMiss(game))
    focusNext()
  }

  /** Saves before drawing, because the ending shows the updated streak. */
  function update(next, newest) {
    game = next
    clearIdeas()
    ui.choices.hidden = true
    ui.choices.replaceChildren()
    const doesCount = onChange(game)
    if (signal.aborted) return
    show(newest)
    if (game.status === 'playing' && hasStarted) clock.restart(newest ? READING_MS : 0)
    else clock.pause()
    if (game.status === 'won') raiseSun()
    if (doesCount && game.status !== 'playing') onStep(game.status)
  }

  function apply(call) {
    if (call.kind === 'choose') {
      hang()
      say('Which one did you mean?')
      ui.choices.replaceChildren(...call.choices.map(option => button(
        [option.title, option.description].filter(Boolean).join(' · '), () => {
          ui.stop.value = option.title
          guess(null, true)
        })))
      ui.choices.hidden = false
      return
    }
    if (call.kind === 'repeat') {
      hang()
      return say(`${call.title} is already on the line.`)
    }
    if (call.kind === 'refused') {
      hang()
      if (call.reason === 'tried') return say(`You already tried ${call.title} here. Your kittens are safe.`)
      if (call.reason === 'shortcut') return say(`Skip ${call.title} this round. Your kittens are safe.`)
      return say(REFUSALS[call.reason], true)
    }
    if (call.kind === 'unsure') {
      hang()
      ui.stop.value = call.title
      return say(`Did you mean ${call.title}? Press Peg it again if so.`)
    }
    if (call.kind === 'miss') {
      say(`I couldn’t find a Wikipedia connection between ${call.here} and ${call.title}. ${costOfMiss(game)}`, !game.isPeaceful)
      return update(addMiss(game, call.title))
    }
    if (call.kind === 'arrival') {
      say(`${call.title} it is. You made it!`)
      return update(arrive(game, call.arrival))
    }
    const { title, points } = call.stop
    const next = addStop(game, call.stop, call.arrival)
    if (next === game) {
      hang()
      return say(`You already tried ${title} here. Your kittens are safe.`)
    }
    if (!call.arrival && photosLeft(game) === 1) {
      say(`${title} fits ${here()} but falls short of ${game.to.title}. ` +
        (game.sprint ? 'That was the last photo.' : costOfMiss(game)), true)
      return update(next, game.sprint ? game.stops.length + 1 : undefined)
    }
    say(call.arrival ? `${title} connects to ${game.to.title}. You made it!` :
      `${tierFor(points).name} · ${title} +${points} · ${call.stop.reason}`)
    if (points >= 70) {
      ui.mascot.classList.remove('cheer')
      requestAnimationFrame(() => { if (!signal.aborted) ui.mascot.classList.add('cheer') })
    }
    update(next, game.stops.length + 1)
  }

  async function guess(event, confirmed = false) {
    event?.preventDefault()
    const text = ui.stop.value.trim()
    if (!text || isBusy || !hasStarted || game.status !== 'playing' || !clock.submit()) return
    ui.choices.hidden = true
    isBusy = true
    hideClue()
    help.disabled = true
    clearIdeas()
    ui.stop.readOnly = true
    ui.peg.disabled = true
    ui.undo.disabled = true
    say('Asking Wikipedia…')
    hang()
    let call
    try {
      call = await judge(game, text, { confirmed })
      if (signal.aborted) return
      isBusy = false
      apply(call)
      if (signal.aborted) return
      if (call.kind !== 'unsure') ui.stop.value = ''
    } catch (error) {
      if (signal.aborted) return
      console.error(error)
      isBusy = false
      hang()
      say(error.message, true)
    } finally {
      if (!signal.aborted) {
        help.disabled = false
        ui.stop.readOnly = false
        ui.peg.disabled = false
        ui.undo.disabled = !canTakeBack(game)
        if (game.status === 'playing') clock.resume({ clarifying: needsRetryTime(call) })
        focusNext()
      }
    }
  }

  function undo() {
    if (isBusy || !hasStarted || !canTakeBack(game) || !clock.submit()) return
    say('Down it comes.')
    update(takeBack(game))
    // The button just left with the last photo, so the keyboard needs somewhere to be.
    if (!game.stops.length) focusNext()
  }

  clearBoard()
  ui.stop.readOnly = false
  ui.stop.value = ''
  ui.peg.disabled = false
  ui.sprint.disabled = false
  ui.sprint.addEventListener('click', () => {
    game = { ...game, sprint: !game.sprint }
    begin()
  }, { signal })
  ui.start.disabled = false
  ui.peace.disabled = false
  ui.peek.hidden = !game.isPeaceful
  ui.undo.textContent = `Take the last one down${game.isPeaceful ? '' : ' (costs a kitten)'}`
  ui.title.textContent = `Get from ${game.from.title} to ${game.to.title}`
  ui.start.addEventListener('click', begin, { signal })
  ui.peace.addEventListener('click', () => onPeace(game), { signal })
  ui.peek.addEventListener('click', () => onAnswer(), { signal })
  ui.guess.addEventListener('submit', guess, { signal })
  ui.stop.addEventListener('input', () => { ui.choices.hidden = true }, { signal })
  ui.choices.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      ui.choices.hidden = true
      ui.stop.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = event.key === 'ArrowDown' ? event.target.nextElementSibling : event.target.previousElementSibling
      next?.focus()
    }
  }, { signal })
  const clearIdeas = attachSuggestions(ui.stop, ui.ideas, {
    signal, lookup: wiki.suggest, context: () => judge.linksFor(here()),
    played: () => exclusions().slice(0, -1),
  })
  if (game.isPeaceful && game.status === 'playing') prepare()
  ui.undo.addEventListener('click', undo, { signal })
  show()

  return { redraw: () => hang(), stop: () => { ui.mascot.classList.remove('cheer'); clock.pause(); raiseSun(); listeners.abort() } }
}
