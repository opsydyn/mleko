import { archivedTakes, controlOwnsSpace } from './workspace.ts'
import { screen } from './acid-screen.js'
import { bridge } from './chain-native.ts'
import { nativeFiles } from './chain-files.ts'
import { chooseProject, connect } from './live-link.ts'
import { canRoute, inputOff, midiInput } from './midi-input.ts'
import { canStage, joins, ready, selectScene, startMerge, type Merge } from './scene-merge.ts'
import type { Answer } from './song-history.ts'
import { evolutionPress, initialRoute, personalityPress, playedStep } from './personality.ts'
import { BrowserHost } from 'effect/ui/html'
import { Effect } from 'effect'
import { defaultMix, engine, type Info } from './chain-engine.ts'
import { mixButtons, mixFrozen } from './chain-model.ts'
import { Action, Studio, type State, two } from './chain-view.ts'
import { keepMoments, momentAudio, momentSelection, preferenceSession, type Span } from './moments.ts'
import { panelBudget } from './chain-timing.ts'
import { exportZip, perform, listen, type Timing } from './chain-audio.ts'
import { rolls, type Score } from './variation-roll.ts'
import {
  curves,
  format,
  recoveryBytes,
  recoveryParts,
  recovery,
  serialize,
  validate,
} from './chain-project.ts'
import { chainGesture, chainPress, type Edit, type Start } from './chain-commands.ts'
import {
  passageView,
  type JournalView,
  describePlan,
  heardChange,
  historyName,
  historyView,
  reviewAnchor,
  type HistoryCommand,
  type ListeningFocus,
} from './history-model.ts'
import {
  bundleFormat,
  bundleLimit,
  songHistory,
  type Pin,
  type SongHistory,
  type Audition,
} from './song-history.ts'
import { channels } from './channels.ts'

declare const __CHAIN_WASM__: string
declare const __CHAIN_DEMO__: string
declare const __CHAIN_EVOLUTION__: string
declare const __CHAIN_LIVE_DEMO__: string
declare const __CHAIN_LIVE_NAME__: string
declare const __CHAIN_TAKE__: string
declare const __CHAIN_PUNCH__: string
declare const __CHAIN_SECTIONS__: string
declare const __CHAIN_REVIEW__: string
declare const __CHAIN_EP__: string
declare const __CHAIN_SIGNALS__: string
declare const __CHAIN_JAM__: readonly object[]
declare const __CHAIN_PLANS__: readonly object[]

const utf8 = new TextEncoder()
const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)
const page = (slot: number) => Math.floor((slot - 1) / 16)
const clearHolds = () => [null, null, null, null, null]
const nameOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
const demo = utf8.encode(__CHAIN_DEMO__)
const demoTake = utf8.encode(__CHAIN_TAKE__)
const harmonica = utf8.encode(__CHAIN_EP__)
const sectionsDemo = utf8.encode(__CHAIN_SECTIONS__)
const sectionNames = ['Intro', 'Build', 'Drop', 'Break', 'Rise', 'Peak', 'Bridge', 'Outro']
type Snapshot = {
  version: string
  data: Uint8Array<ArrayBuffer>
  pattern: number
  bar: number
  step: number
  seed: number
  first: number
  last: number
}
type Document = Score & { swing: number }
type Recording = { doc: Document; data: Uint8Array; info: Info; unsaved: boolean }

function download(name: string, content: Uint8Array | Blob) {
  const url = URL.createObjectURL(
    content instanceof Blob ? content : new Blob([new Uint8Array(content)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}

function controller(module: WebAssembly.Module, show: (s: State) => void) {
  const files = nativeFiles()
  let transferring = false, warned = false
  const editor = engine(module)
  const opening = __CHAIN_LIVE_DEMO__ || __CHAIN_EVOLUTION__
  editor.input(opening ? utf8.encode(opening) : demo, 0)
  let data = editor.score(),
    saved = data
  let book = songHistory(module, data)
  let info = editor.info()
  let song: Document = JSON.parse(decode(data))
  let take: Recording | undefined
  let alternate: Recording | undefined
  let phrase: Uint8Array | undefined
  type Selection = { join?: number; pair: import('./song-history.ts').Passage; bar: number }
  let review:
    | {
        id: string
        passage: undefined | (Selection & { journal: JournalView })
        base: Uint8Array
        data: Uint8Array
        original: Info
        info: Info
        before: Snapshot
        song: Document
        candidate: Document
        focus: ListeningFocus
        anchor: number
        duration: number
        held: State['held']
        render: Audition | null
      }
    | undefined
  let live: ReturnType<typeof perform> | undefined
  // Replay overrides are local to one audition. Keep new performance
  // settings outside the score, project and history snapshots.
  const auditionMix = new Map<number, number>()
  let beforeLoop: State['mix'] = defaultMix
  let endLoop: ReturnType<typeof listen> | undefined
  let cancelStart: (() => void) | undefined
  let cancel: (() => void) | undefined
  const history: Snapshot[] = [],
    future: Snapshot[] = []
  const graphics = new Map<number, ReturnType<typeof rolls>>()
  const passes: Timing[] = []
  // The audio thread owns time. Present one current frame, never a backlog
  // of stale frames. Button presses and final states supersede queued paints.
  let liveInterval = 200
  let paint = 0,
    lastPaint = -Infinity,
    peak = 0
  // A button press during a performance records only the displayed bar.
  // The take arrives after Stop. No history calls or copies touch the worklet.
  const marks = new Set<number>()
  const favourites = momentSelection()
  const preferences = preferenceSession()
  // A borrowed pick lives only in this editor. Loading it never imports
  // versions or preferences from another song into the current journal.
  let fullSet = true
  let borrowed: ReturnType<typeof favourites.view>['memory']
  let previousSession: { head: string; tip: string; take: Uint8Array; alternate?: Uint8Array } | undefined
  let preview: { before: State; sideB: boolean; a: Recording; b: Recording } | undefined
  function momentView(m: State): State['moments'] {
    const { count, a, b, pair, other, choice, memory: local } = favourites.view(book.state)
    const memory = borrowed ?? local
    const heard = preferences.ready(book.state, pair)
    const idle = !m.mode && !m.loading && !m.exporting && !m.review && !m.journal?.merge
    const canRecall = !!memory && !m.loading && !m.locked && canRoute(m.input.mode)
      && (idle || m.mode === 'record' || m.mode === 'play')
    const memoryLabel = borrowed ? 'FILE · ' + borrowed.label
      : !count ? '' : local ? 'ASTRA · ' + local.label
      : choice ? 'Pick saved · No clear motif'
      : !pair?.a ? 'No eligible pair' : heard ? 'Choose your favourite' : 'Hear both to choose'
    const liveTake = m.mode === 'record' || m.mode === 'replay'
    const visible = !m.review && !m.journal?.merge && !!(liveTake || count || borrowed || m.take || marks.size)
    const canSave = !!idle && m.take && m.first > 0 && m.last <= m.completeBars
    const detail = preview
      ? (preview.sideB ? b : a) + ' · Listen on the same clock · A / B to switch · Esc to stop'
      : liveTake ? marks.size >= 16 ? '16 bars marked · Stop to save the complete bars.'
        : 'Keep the current bar · Complete bars become versions on Stop.'
      : borrowed ? 'Use Memory with Direct and Memory · Drop Pick in History to release borrowed memory.'
      : pair ? (pair.a ? 'Cycle equal-length passages at the same tempo.' : 'Compare the recorded passage with its backing score.') +
        ' Save History to keep them.'
      : canSave ? 'Set In and Out to keep this passage with both voices and mixer moves.'
      : 'Choose complete recorded bars with In and Out.'
    return {
      visible, queued: marks.size, count, a, b, detail,
      memoryLabel, borrowed: !!borrowed, choice, canPrefer: !!idle && heard, canUnpick: !!idle && !!choice,
      slots: memory?.slots ?? [], fullSet, canSet: canRecall && (memory?.slots.length ?? 0) > 1,
      canRecall, recall: preferences.armed,
      canMark: liveTake && !m.loading && marks.size < 16 && !marks.has(m.bar),
      canSave, canCycleA: !!idle && other, canCycle: !!idle && count > 1, canListen: !!idle && !!pair,
      playing: !!preview, sideB: !!preview?.sideB,
    }
  }
  function samePerformance() {
    return previousSession?.head === book.state.head && previousSession.take === take?.data &&
      previousSession.alternate === alternate?.data
  }
  function keep(spans: Span[], skipped = 0) {
    if (!take || !spans.length) return say('The marked bar was incomplete. Keep a complete bar from the take.', true)
    keepMoments(book, samePerformance() && previousSession?.tip === book.state.tip ? null : decode(snapshot()), spans)
    previousSession = { head: book.state.head, tip: book.state.tip, take: take.data, ...(alternate ? { alternate: alternate.data } : {}) }
    update({
      journal: historyView(book, !!state.journal?.visible, false, book.state.tip),
      message: spans.length + (spans.length === 1 ? ' favourite saved.' : ' favourites saved.') +
        (skipped ? ' Skipped an incomplete bar.' : '') + ' Use Play A/B to listen or Save History to export.',
      warning: !!skipped,
    })
    checkpoint()
  }
  function finishMoments() {
    const bars = [...marks]
    marks.clear()
    const complete = bars.filter(bar => bar <= state.completeBars)
    try {
      keep(complete.map(bar => ({ first: bar, last: bar })), bars.length - complete.length)
    } catch (e) {
      say('Favourites could not be saved. The take is still available. ' + nameOf(e), true)
    }
  }
  function leaveMoments(error = '') {
    if (!preview) return
    const { before } = preview
    preview = undefined
    endLoop = undefined
    graphics.clear()
    update({ ...before, auto: state.auto, recoverable: state.recoverable, confirm: '',
      hasTiming: passes.length > 0, message: error || 'Comparison stopped. Your session is unchanged.', warning: !!error })
  }
  function playMoments() {
    const { pair } = favourites.view(book.state)
    if (!state.moments.canListen || !pair || live || cancel || endLoop) return
    const { a, b } = momentAudio(book, pair)
    const read = (side: typeof a) => {
      const h = engine(module)
      h.input(side.bytes, +side.take)
      return { data: side.bytes, doc: JSON.parse(decode(h.score())), info: h.info(), unsaved: false }
    }
    const session = { before: state, a: read(a), b: read(b), sideB: false }
    preferences.begin(book.state, pair)
    preview = session
    graphics.clear()
    update({ mode: 'loop', loading: true, message: 'Rendering favourites…', warning: false, peak: 0,
      compare: false, sideB: false, confirm: '', time: 0, size: 0, misses: null })
    try {
      endLoop = listen(module, a.bytes, a.take, a.range, state.small,
        n => say('Preparing ' + (n < 100 ? 'passage' : 'audio') + ' · ' + n + '%'),
        r => {
          if (preview !== session) return
          preferences.listen(session.sideB, r.sideSeconds)
          const current = session.sideB ? session.b : session.a
          const [first, last] = session.sideB ? b.range : a.range
          update({
            ...patternView(r.pattern, r.step, session.sideB),
            order: current.info.order, points: current.info.points, sections: current.info.sections,
            patterns: current.doc.patterns.length, wave: current.info.wave,
            bpm: current.doc.bpm, swing: current.doc.swing, first, last,
            bankPage: page(r.pattern), bar: r.bar, chainPage: page(r.bar),
            loading: false, time: r.time, peak: r.peak, values: r.values, mix: r.mix, misses: r.misses,
            message: 'Favourite ' + (session.sideB ? 'B' : 'A') + ' · Bars ' + first + '–' + last,
          }, !state.loading)
        }, leaveMoments, b.bytes, undefined, false, undefined, false,
        { ...b, clock: { rate: session.b.info.rate, starts: session.b.info.starts } })
    } catch (e) {
      leaveMoments(nameOf(e))
    }
  }
  function momentCommand(id: string) {
    if (preview) {
      if (id === 'momentListen' || id === 'stop' || id === 'listen') return stop()
      if (!state.loading && (id === 'momentSwap' || (id === 'sideB' && !preview.sideB) || (id === 'sideA' && preview.sideB))) {
        endLoop?.swap()
        preview.sideB = !preview.sideB
        update({})
      }
      return
    }
    if (id === 'momentImport' && state.journal?.visible && !state.mode && !state.review &&
        !state.locked && !state.loading && !state.exporting && !state.journal.merge) {
      if (borrowed) {
        fullSet = true
        borrowed = undefined
        preferences.disarm()
        say('Released the borrowed motif. Your own picks are unchanged.')
      } else chooseMemory()
    } else if (id === 'momentSet' && state.moments.canSet) {
      fullSet = !fullSet
      say(fullSet ? 'Use Memory to let the motifs trade calls and answers.' : 'Use Memory to recall only the lead.')
    } else if (id === 'momentRecall' && state.moments.canRecall) {
      preferences.toggle()
      say(preferences.armed ? 'Select Direct and Memory, then arm Keys or MIDI. Develop varies the saved figure.'
        : 'Saved motif off. Your picks are unchanged.')
    } else if (id === 'momentPreferA' || id === 'momentPreferB' || id === 'momentUnpick') {
      const { pair, choice } = favourites.view(book.state)
      const pick = id === 'momentUnpick' ? null : id === 'momentPreferA' ? 'a' : 'b'
      if (!pair?.a || pick === choice || !(pick ? state.moments.canPrefer : state.moments.canUnpick)) return
      preferences.decide(book, pair, pick)
      update({ journal: historyView(book, !!state.journal?.visible, false, pick ? pair[pick]!.id : pair.b.id),
        message: (pick ? 'Pick saved.' : 'Pick cleared.') + ' Save History to carry this decision into another session.',
        confirm: '', warning: false })
      checkpoint()
    } else if (id === 'momentMark' && state.moments.canMark) {
      marks.add(state.bar)
      update({})
    } else if (id === 'momentSave' && state.moments.canSave) {
      keep([{ first: state.first, last: state.last }])
    } else if (id === 'momentListen') playMoments()
    else if (state.moments.canCycle && (id === 'momentA' || id === 'momentB')) {
      favourites.select(book.state, id === 'momentA' ? 'a' : 'b')
      update({})
    }
  }
  function patternView(pattern: number, step: number, sideB = false) {
    const doc = preview ? (sideB ? preview.b : preview.a).doc : review ? (sideB ? review.candidate : review.song) : (take?.doc ?? song)
    const key = sideB ? -pattern : take ? 100 + pattern : pattern
    let roll = graphics.get(key)
    if (!roll) {
      roll = rolls(doc, undefined, pattern)
      graphics.set(key, roll)
    }
    return {
      pattern,
      step,
      notes: doc.patterns[pattern - 1].steps,
      labels: roll.labels[0],
      info: roll.info,
      chart: roll.chart[0],
    }
  }
  const selected = (
    bar: number,
    pattern = (review?.original ?? take?.info ?? info).order[bar - 1],
    step = 1,
  ) => ({
    bar,
    values: (review?.original ?? take?.info ?? info).points[bar - 1],
    chainPage: page(bar),
    bankPage: page(pattern),
    ...patternView(pattern, step),
  })
  let state: State = {
    desk: 'perform',
    nativeAudio: !!bridge('acidJam'),
    rate: 0,
    input: inputOff,
    moments: { visible: false, canMark: false, canSave: false, queued: 0, count: 0, a: '', b: '',
      slots: [], fullSet: true, canSet: false, memoryLabel: '', borrowed: false, choice: '', canPrefer: false, canUnpick: false, canRecall: false, recall: false,
      canCycleA: false, canCycle: false, canListen: false, playing: false, sideB: false, detail: '' },
    mix: defaultMix,
    mixOpen: __CHAIN_LIVE_NAME__.startsWith('Countercurrent') || __CHAIN_LIVE_NAME__.startsWith('Afterimage') || __CHAIN_LIVE_NAME__.startsWith('Room to Play') || __CHAIN_LIVE_NAME__.startsWith('Long Memory') || __CHAIN_LIVE_NAME__.startsWith('Second Nature'),
    route: __CHAIN_LIVE_DEMO__ ? { from: __CHAIN_LIVE_NAME__.startsWith('Afterimage') ? 'industrial' : 'hypnotic', via: 'psychedelic', to: 'peak_time' } : initialRoute,
    ...selected(1),
    journal: historyView(book, false, false),
    revision: info.revision,
    patterns: song.patterns.length,
    order: info.order,
    first: 1,
    last: info.order.length,
    sections: info.sections,
    expanded: false,
    sectionName: sectionNames[0],
    curve: curves[0],
    review: '',
    heard: 0,
    phraseLabel: '',
    lane: 0,
    points: info.points,
    wave: info.wave,
    bpm: song.bpm,
    swing: song.swing,
    held: clearHolds(),
    locked: song.locked,
    name: __CHAIN_LIVE_DEMO__ ? __CHAIN_LIVE_NAME__
      : __CHAIN_EVOLUTION__ ? 'Double Return · Astra 6.5' : 'Pressure Evolution',
    mode: '',
    time: 0,
    peak: 0,
    misses: null,
    hasTiming: false,
    auto: 'LOCAL',
    recoverable: false,
    size: 0,
    small: false,
    eco: false,
    message: '',
    warning: false,
    confirm: '',
    loading: false,
    exporting: false,
    latch: false,
    latched: 0,
    pending: 0,
    seed: 303,
    dirty: false,
    take: false,
    compare: false,
    demoB: false,
    sideB: false,
    completeBars: 0,
    takeRate: 0,
    punchDone: false,
    takeSeconds: 0,
    moves: 0,
    unsaved: false,
    alternateUnsaved: false,
    undo: false,
    redo: false,
  }
  // The roll is fixed during worklet playback. Move just its accessible
  // cursor between dashboard snapshots, including on the two-row layout.
  let cursor: Element | null = null
  function syncCursor() {
    const next = state.mode && state.mode !== 'loop'
      ? mount.querySelectorAll('.scoreRoll .cell')[state.step - 1] ?? null
      : null
    if (next === cursor) return
    cursor?.removeAttribute('aria-current')
    next?.setAttribute('aria-current', 'step')
    cursor = next
  }
  const update = (patch: Partial<State>, telemetry = false) => {
    if (files && patch.message?.startsWith('Downloaded '))
      patch = { ...patch, message: 'Saved ' + patch.message.slice(11) }
    const next = { ...state, ...patch }
    state = { ...next, moments: momentView(next) }
    if (files) {
      const dirty = !!(state.dirty || state.journal?.unsaved || state.unsaved || state.alternateUnsaved ||
        state.mode || state.exporting || transferring)
      if (dirty !== warned) {
        warned = dirty
        void files.dirty(dirty).catch(() => { warned = !dirty })
      }
    }
    if (!telemetry) {
      if (paint) cancelAnimationFrame(paint)
      paint = 0
      peak = 0
      show(state)
      syncCursor()
      return
    }
    peak = Math.max(peak, state.peak)
    if (paint || document.hidden) return
    paint = requestAnimationFrame((now) => {
      paint = 0
      syncCursor()
      const interval = state.mode === 'loop' || state.mode === 'buffer'
        ? state.eco ? 300 : state.mode === 'loop' ? 70 : 200
        : liveInterval
      if (state.bar === visibleBar && now - lastPaint < interval)
        return
      lastPaint = now
      visibleBar = state.bar
      show({ ...state, peak })
      peak = 0
    })
  }
  let visibleBar = 0
  const say = (message = '', warning = false) => update({ message, warning })
  const failure = (e: unknown) => say(nameOf(e), true)
  function save(name: string, content: Uint8Array | Blob, done: () => void) {
    if (!files) {
      download(name, content)
      done()
      return
    }
    transferring = true
    update({ loading: true })
    void files.save(name, content).then(saved => {
      if (saved) done()
      else say('Save cancelled.')
    }).catch(failure).finally(() => {
      transferring = false
      update({ loading: false })
    })
  }
  function timingReport() {
    const format = state.nativeAudio ? 'acid-pal/chain-timing/1' : 'acid-pal/browser-timing/1'
    return JSON.stringify({ format, passes }, null, 2) + '\n'
  }
  if (files) window.addEventListener('acid-copy-timing', () => {
    if (!passes.length) return say('Finish a pass before copying timing.')
    void files.copy(timingReport()).then(() => say('Copied timing report.'), failure)
  })
  const snap = (): Snapshot => ({
    version: book.state.head,
    data,
    bar: state.bar,
    pattern: state.pattern,
    step: state.step,
    seed: state.seed,
    first: state.first,
    last: state.last,
  })
  const title = () =>
    (state.name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 54) || 'ACID-PAL') +
    (alternate ? (state.sideB ? '-B' : '-A') : '')
  function readScore() {
    info = editor.info()
    song = JSON.parse(decode(data))
    graphics.clear()
  }
  function display(bar: number, pattern: number, step: number, seed: number, message = '') {
    const length = info.order.length
    const first = Math.min(state.first, length)
    const last = state.last === state.order.length ? length : Math.min(state.last, length)
    update({
      ...selected(bar, pattern, step),
      first,
      last,
      points: info.points,
      sections: info.sections,
      order: info.order,
      revision: info.revision,
      patterns: song.patterns.length,
      bpm: song.bpm,
      swing: song.swing,
      wave: info.wave,
      locked: song.locked,
      dirty: data !== saved,
      undo: !!history.length,
      redo: !!future.length,
      seed,
      time: 0,
      message,
      warning: false,
    })
  }
  function edit(
    action: Edit,
    bar = state.bar,
    pattern = state.pattern,
    step = state.step,
    seed = state.seed,
    message = '',
    before = snap(),
    revision = state.revision,
    pin: Pin = book.state,
  ) {
    if (revision !== info.revision) throw Error('Score changed. Inspect the current version.')
    if (action.op === 'approve') throw Error('Decide the staged proposal instead.')
    book.change(pin, { kind: 'edit', edit: action })
    editor.input(utf8.encode(book.version().score), 0)
    committed(bar, pattern, step, seed, message, before)
  }
  function committed(
    bar: number,
    pattern: number,
    step: number,
    seed: number,
    message: string,
    before: Snapshot,
  ) {
    history.push(before)
    if (history.length > 64) history.shift()
    future.length = 0
    data = editor.score()
    readScore()
    display(bar, pattern, step, seed, message)
    update({ journal: historyView(book, !!state.journal?.visible, false) })
    checkpoint()
  }
  function restore(stack: Snapshot[], other: Snapshot[]) {
    const s = stack.at(-1)
    if (!s) return
    const before = snap()
    book.change(book.state, { kind: 'restore', target: s.version })
    stack.pop()
    other.push(before)
    editor.input(s.data, 0)
    data = s.data
    readScore()
    display(s.bar, s.pattern, s.step, s.seed)
    update({ first: s.first, last: s.last, journal: historyView(book, !!state.journal?.visible, false) })
    checkpoint()
  }
  function inspect(bytes: Uint8Array): Recording {
    const check = engine(module)
    check.input(bytes, 1)
    return { doc: JSON.parse(decode(check.score())), data: bytes, info: check.info(), unsaved: false }
  }
  const takeState = () => ({
    patterns: take?.doc.patterns.length ?? song.patterns.length,
    sections: take?.info.sections ?? info.sections,
    points: take?.info.points ?? info.points,
    take: !!take,
    compare: !!alternate,
    demoB: take?.data === demoTake && !alternate,
    takeRate: take?.info.rate ?? 0,
    completeBars: take
      ? take.info.starts.filter((f) => f <= (take!.info.stop ?? take!.info.frames)).length - 1
      : 0,
    order: take?.info.order ?? info.order,
    unsaved: take?.unsaved ?? false,
    alternateUnsaved: alternate?.unsaved ?? false,
    moves: take?.info.moves ?? 0,
    takeSeconds: take ? take.info.frames / take.info.rate : 0,
    wave: take?.info.wave ?? info.wave,
  })
  function remember(bytes: Uint8Array, persist = true) {
    if (persist) checkpoint()
    const { points } = JSON.parse(decode(bytes))
    const names = channels.filter((_, i) => points[0][i] !== null).map((c) => c.label)
    const lanes = names.length === 5 ? 'All knobs' : names.length === 1 ? names[0] : names.length + ' knobs'
    phrase = bytes
    update({
      expanded: true,
      phraseLabel: lanes.toUpperCase() + ' / ' + two(points.length),
      warning: false,
      message:
        names.join(', ') + ' copied. Choose a destination and paste to repeat or trim these downbeats.',
    })
  }
  function capture(all: boolean) {
    const { first, last, lane } = state
    let source = editor
    if (take) {
      source = engine(module)
      source.input(take.data, 1)
      source.input(source.takeScore(first, last), 0)
    }
    remember(source.phrase(first, last, all ? 5 : lane))
  }
  function stageReview(bytes: Uint8Array, persist = true) {
    if (take || review) throw Error('Finish this review or clear takes first.')
    const existing = book.pending(bytes)
    if (!existing) book.change(book.state, { kind: 'stage', packet: decode(bytes) })
    openPlan(existing || book.state.tip)
    if (persist) checkpoint()
  }
  function openPlan(id: string, passage?: Selection) {
    if (take || review) throw Error('Finish this review or clear takes first.')
    const previous = state.journal!
    const pair = passage
      ? { ...passage.pair, impact: null, before: '', after: '', lanes: [], packet: '', render: null }
      : book.pair(id)
    const item = book.state.proposals.find((p) => p.id === id)!
    const a = engine(module),
      b = engine(module)
    const base = utf8.encode(pair.base),
      candidate = utf8.encode(pair.candidate)
    a.input(base, 0)
    b.input(candidate, 0)
    const original = a.info(),
      plan = b.info()
    const { first, last, impact } = pair
    const summary = describePlan(pair)
    const anchor = passage?.bar ?? reviewAnchor(pair)
    const baseSong = JSON.parse(pair.base)
    const duration = (original.starts[last] - original.starts[first - 1]) / 48000
    // Time the first changed attack with the same swing offset as Rust.
    const local = impact?.phrase?.find((b) => b.bar === anchor)
    const step = (local?.steps[0] ?? impact?.steps[0] ?? 1) - 1
    const offset = step + ((step % 2) * (baseSong.swing - 50)) / 50
    const boundary = (bar: number) => (original.starts[bar] - original.starts[first - 1]) / 48000
    const focus = impact?.phrase
      ? { start: boundary(impact.first - 1), end: boundary(impact.last) }
      : impact
        ? boundary(anchor - 1) + (offset * 15) / baseSong.bpm
        : null
    const before = snap()
    review = {
      passage: passage && { ...passage, journal: previous },
      id,
      base,
      data: candidate,
      original,
      info: plan,
      before,
      song: baseSong,
      candidate: JSON.parse(pair.candidate),
      focus: passage?.join ? boundary(passage.join - 1) : focus,
      anchor,
      duration,
      held: state.held,
      render: null,
    }
    graphics.clear()
    const historical = !!passage || item.state !== 'pending'
    update({
      ...selected(anchor, original.order[anchor - 1], step + 1),
      expanded: true,
      first,
      last,
      sideB: false,
      heard: 0,
      held: clearHolds(),
      bpm: review.song.bpm,
      swing: review.song.swing,
      wave: original.wave,
      patterns: review.song.patterns.length,
      order: original.order,
      sections: original.sections,
      points: original.points,
      journal: passage
        ? passageView(previous, passage.pair, passage.bar)
        : historyView(book, !!state.journal?.visible, true, id, '', id),
      review: passage
        ? 'Scores · Bars ' + first + '–' + last + ' · Both at A’s tempo (' + baseSong.bpm + ' BPM)'
        : item.agent +
          ' / ' +
          item.operation +
          ' · ' +
          item.state.toUpperCase() +
          ' · ' +
          (impact
            ? (impact.scenes && !historical ? 'Accept applies all scenes. ' : '') +
              (impact.phrase
                ? 'Play bars ' + impact.first + '–' + impact.last + ' in full'
                : 'Listen through bar ' + anchor) +
              ' on A and B · ' +
              summary.detail +
              ' · ' +
              summary.changes
            : summary.detail) +
          ' — ' +
          item.note,
      message: historical
        ? 'Historical comparison. Close to return to the current song.'
        : 'Listen to both sides, then stop to accept or reject. Later keeps this plan pending.',
      warning: false,
    })
  }
  function leaveReview(message: string) {
    if (!review) return
    const { before, id, held, passage } = review
    review = undefined
    graphics.clear()
    update({
      ...selected(before.bar, before.pattern, before.step),
      first: before.first,
      last: before.last,
      held,
      bpm: song.bpm,
      swing: song.swing,
      wave: info.wave,
      patterns: song.patterns.length,
      order: info.order,
      sections: info.sections,
      points: info.points,
      review: '',
      heard: 0,
      sideB: false,
      journal: passage?.journal ?? historyView(book, !!state.journal?.visible, true, id),
      message,
      warning: false,
    })
    checkpoint()
  }
  function decide(approve: boolean, revision: string, pin?: Pin & { proposal: string }) {
    if (!review || endLoop || !pin || review.id !== pin.proposal || revision !== info.revision) return
    if (!approve) {
      book.change(pin, { kind: 'reject', proposal: review.id })
      return leaveReview('Rejected. The song is unchanged.')
    }
    const { before, id, render } = review
    if (state.heard !== 3 || !render || state.journal?.activeState !== 'pending') return
    const savedRender = book.state.proposals.find((p) => p.id === id)?.render
    if (savedRender?.a !== render.a || savedRender?.b !== render.b)
      throw Error('Audition not recorded. Listen to both sides again.')
    book.change(pin, { kind: 'accept', proposal: id })
    editor.input(utf8.encode(book.version().score), 0)
    const { first, last } = state
    const anchor = review.anchor
    const pattern = review.info.order[anchor - 1]
    review = undefined
    update({ review: '', heard: 0, sideB: false })
    committed(anchor, pattern, 1, state.seed, 'Accepted the plan. Undo restores the original.', before)
    update({ first, last, journal: historyView(book, !!state.journal?.visible, true, id) })
  }
  function load(bytes: Uint8Array, name: string, journal?: SongHistory) {
    const raw = JSON.parse(decode(bytes))
    if (raw?.format === bundleFormat) return installBook(songHistory(module, bytes, true), name)
    if (raw?.format === format) return reopen(validate(module, bytes), false, false, journal)
    if (raw?.format === 'acid-pal/arrangement-review/1' || raw?.format === 'acid-pal/song-review/1')
      return stageReview(bytes)
    if (raw?.format === 'acid-pal/automation-phrase/1') return remember(editor.readPhrase(bytes))
    const recording = raw?.format === 'acid-pal/studio-take/1' ? inspect(bytes) : undefined
    const file = engine(module)
    file.input(bytes, recording ? 1 : 0)
    const next = journal ?? songHistory(module, file.score())
    if (bytes === harmonica && !journal) {
      next.change(
        next.state,
        { kind: 'checkpoint', name: 'original' },
        { kind: 'stage', packet: __CHAIN_SIGNALS__ },
      )
      const base = decode(file.score())
      for (const plan of __CHAIN_PLANS__) {
        next.change(next.state, { kind: 'stage', packet: JSON.stringify({ ...plan, base }) })
      }
      next.markSaved()
    }
    editor.input(file.score(), 0)
    book = next
    previousSession = undefined
    preferences.reset()
    fullSet = true
    borrowed = undefined
    take = recording
    alternate = undefined
    saved = data = editor.score()
    readScore()
    history.length = future.length = 0
    display(1, info.order[0], 1, 303)
    update({
      name,
      journal: historyView(book, !!journal || !!state.journal?.visible, !!book.state.proposals.length),
      first: 1,
      last: info.order.length,
      expanded: !!info.sections.length,
      sectionName: sectionNames[0],
      lane: 0,
      held: clearHolds(),
      ...takeState(),
      sideB: false,
      message:
        bytes === sectionsDemo
          ? 'Pick a section and press Listen. Stems ZIP exports all six parts from bar one.'
          : bytes === demoTake
            ? 'Choose Demo B, then Listen. Switch A and B to compare cutoff on bars 05–12.'
            : take
              ? 'Replay the take or select a lane and range to punch in.'
              : '',
    })
  }
  const vault = recovery()
  let saving = vault
    .read()
    .then((items) => {
      update({ recoverable: !!items.length, auto: items.length ? 'RECOVERY READY' : 'LOCAL' })
    })
    .catch(() => update({ auto: 'SAVE TO FILE' }))
  let queued = false
  function snapshot() {
    const cursor = review?.before ?? state
    return serialize({
      format,
      name: state.name,
      score: decode(data),
      take: take ? decode(take.data) : null,
      alternate: alternate ? decode(alternate.data) : null,
      sideB: !!alternate && state.sideB,
      review: null,
      phrase: phrase ? decode(phrase) : null,
      first: cursor.first,
      last: cursor.last,
      bar: cursor.bar,
      step: cursor.step,
      pattern: cursor.pattern > song.patterns.length ? info.order[cursor.bar - 1] : cursor.pattern,
      lane: state.lane,
      seed: state.seed,
      held: review?.held ?? state.held,
      curve: state.curve,
      eco: state.eco,
      small: state.small,
    })
  }
  function checkpoint() {
    // Resolve the complete edit first, including its cursor and range. Never
    // serialize on a telemetry tick or while a live gesture is in progress.
    if (queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      try {
        const bytes = recoveryBytes(snapshot(), book.bundle(), review?.id ?? '')
        update({ auto: 'SAVING…' })
        saving = saving
          .then(() => vault.write(bytes))
          .then(() => update({ auto: 'AUTO SAVED', recoverable: true }))
          .catch((e) => {
            update({ auto: 'SAVE TO FILE' })
            failure(e)
          })
      } catch (e) {
        update({ auto: 'SAVE TO FILE' })
        failure(e)
      }
    })
  }
  function reopen(
    doc: ReturnType<typeof validate>,
    recovered: boolean,
    previous = false,
    journal?: SongHistory,
  ) {
    const { p, score, a, b } = doc
    const next = journal ?? songHistory(module, serialize(p))
    if (next.version().score !== decode(score)) throw Error('History and project scores differ.')
    book = next
    previousSession = undefined
    preferences.reset()
    fullSet = true
    borrowed = undefined
    if (recovered) book.markRecovered()
    editor.input(score, 0)
    data = editor.score()
    saved = recovered ? data.slice() : data
    readScore()
    take = a
    alternate = b
    if (recovered && take) take.unsaved = true
    if (recovered && alternate) alternate.unsaved = true
    history.length = future.length = 0
    phrase = undefined
    display(p.bar, p.pattern, p.step, p.seed)
    update({
      ...takeState(),
      ...selected(p.bar, a?.info.order[p.bar - 1] ?? p.pattern, p.step),
      name: p.name,
      journal: historyView(book, !!journal || !!state.journal?.visible, !!book.state.proposals.length),
      first: p.first,
      last: p.last,
      lane: p.lane,
      curve: p.curve,
      held: p.held,
      expanded: true,
      eco: p.eco,
      small: p.small,
      sideB: p.sideB,
      phraseLabel: '',
      confirm: '',
    })
    if (doc.phrase) remember(doc.phrase, false)
    if (p.review && !journal) stageReview(utf8.encode(p.review), false)
    say(
      previous
        ? 'Newest save was invalid. Recovered the previous session.'
        : recovered
          ? 'Recovered the last local session. Save Project to keep a copy.'
          : 'Opened project.',
      previous,
    )
  }
  async function recover() {
    update({ loading: true })
    try {
      await saving
      const snapshots = await vault.read()
      for (const [index, bytes] of snapshots.entries()) {
        let doc, next, active
        try {
          const { project, bundle, plan } = recoveryParts(bytes)
          doc = validate(module, project)
          next = bundle ? songHistory(module, bundle, true) : undefined
          if (next && next.version().score !== decode(doc.score)) continue
          if (plan && (!next || doc.a || !next.state.proposals.some((entry) => entry.id === plan))) continue
          active = plan
        } catch {
          continue
        }
        if (index > 0) vault.usedPrevious()
        reopen(doc, true, index > 0, next)
        if (active) openPlan(active)
        return
      }
      throw Error('No valid local project found. Open a saved project file.')
    } catch (e) {
      failure(e)
    } finally {
      update({ loading: false })
    }
  }
  const file = document.createElement('input')
  let phraseOnly = false,
    reviewOnly = false
  file.type = 'file'
  file.accept = '.json,application/json'
  file.oncancel = () => {
    reviewOnly = false
  }
  function picker(input: HTMLInputElement, load: (file: File) => Promise<void>) {
    input.onchange = () => {
      const file = input.files?.[0]
      if (file) void load(file)
    }
    return () => {
      if (!files) return input.click()
      transferring = true
      void files.open().then(file => {
        if (file) return load(file)
        input.dispatchEvent(new Event('cancel'))
      }).catch(failure).finally(() => {
        transferring = false
        update({})
      })
    }
  }
  const chooseFile = picker(file, async f => {
    if (!f || live || cancel || endLoop) return
    update({ loading: true })
    try {
      if (f.size > bundleLimit) throw Error('Choose a history up to 64 MiB.')
      const bytes = new Uint8Array(await f.arrayBuffer())
      if (reviewOnly) stageReview(bytes)
      else if (phraseOnly) remember(editor.readPhrase(bytes))
      else load(bytes, f.name.replace(/(\.(take|history))?\.json$/i, ''))
    } catch (e) {
      failure(e)
    } finally {
      reviewOnly = false
      file.value = ''
      update({ loading: false })
    }
  })
  const pickFile = document.createElement('input')
  pickFile.type = 'file'
  pickFile.accept = '.json,application/json'
  const chooseMemory = picker(pickFile, async f => {
    if (!f || state.mode || state.loading || state.exporting || state.review || state.locked) return
    update({ loading: true })
    try {
      if (f.size > bundleLimit) throw Error('Choose a history up to 64 MiB.')
      const source = songHistory(module, new Uint8Array(await f.arrayBuffer()), true)
      const pick = momentSelection().view(source.state).memory
      if (!pick) throw Error('Choose a history with a preferred motif or one melodic favourite.')
      preferences.disarm()
      fullSet = true
      borrowed = pick
      say('Borrowed ' + pick.label + ' for this session. Enable Use Memory before arming.')
    } catch (e) {
      failure(e)
    } finally {
      pickFile.value = ''
      update({ loading: false })
    }
  })
  let answers: Answer[] = []
  const answerRolls = new WeakMap<Answer['bars'][number], ReturnType<typeof rolls>>()
  const midi = midiInput({
    midiMode: mode => {
      if (mode < 5) preferences.disarm()
      const memory = preferences.armed ? borrowed ?? favourites.view(book.state).memory : undefined
      live?.midiMode(mode, memory && (fullSet ? memory.figures : [memory.seed]))
    },
    midi: (status, pitch, velocity, stamp) => live?.midi(status, pitch, velocity, stamp),
  }, input => update({ input }))
  let generation = 0
  const emptyDeck = () => ({
    names: answers.map((a) => a.name),
    linked: false,
    conductor: 0,
    answer: 0,
    offset: 0,
    next: 0,
    at: 0,
    count: 0,
  })
  const idleDeck = () => !state.replies?.next && !state.replies?.answer && !state.pending && !state.latched
  function disconnect() {
    generation++
    if (state.replies?.linked) void files?.unlink().catch(failure)
    if (state.replies?.linked) update({ replies: { ...state.replies, linked: false } })
  }
  function cut() {
    midi.close()
    disconnect()
    live?.cue(4)
    say('Queue cleared. The current bar finishes on the clock.')
  }
  function receive(bytes: Uint8Array) {
    const fresh = book.answers(bytes)
    if (!fresh.length) throw Error('No new note phrases for this song.')
    answers = fresh
    update({
      replies: { ...emptyDeck(), ...state.replies, names: fresh.map((a) => a.name) },
      message: 'Replies loaded for this pass only.',
      warning: false,
    })
  }
  async function loadReplies() {
    const token = ++generation
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    picker(input, async f => {
      try {
        if (!f || !f.size || f.size > bundleLimit) throw Error('Choose a portable history up to 64 MiB.')
        const bytes = new Uint8Array(await f.arrayBuffer())
        if (generation === token && idleDeck()) receive(bytes)
      } catch (e) {
        if (token === generation) failure(e)
      }
    })()
  }
  async function link() {
    const token = ++generation
    try {
      const poll = files ? await files.link() : await connect(await chooseProject())
      if (!poll) return
      if (token !== generation || !state.replies || !idleDeck()) {
        if (!state.replies?.linked) await files?.unlink()
        return
      }
      update({
        replies: { ...state.replies, linked: true },
        message: 'Watching for new jam submissions. Cut Queue disconnects.',
      })
      while (token === generation) {
        const bytes = await poll(idleDeck())
        if (token !== generation) return
        if (bytes && idleDeck()) {
          receive(bytes)
          live?.answer(1, answers[0].packet)
        }
        await new Promise((resolve) => setTimeout(resolve, 750))
      }
    } catch (e) {
      if (token === generation) {
        cut()
        failure(e)
      }
    }
  }
  function launch({ mode, frames, punch, jamKeys }: Start) {
    // A shortcut for the regular user actions. The audio engine must confirm
    // the route before keyboard monitoring can start. Never open a MIDI port.
    let shortcut = jamKeys ? 'cue' : ''
    if (
      live ||
      endLoop ||
      cancel ||
      state.loading ||
      (mode === 'record' && take) ||
      ((mode === 'replay' || mode === 'punch') && !take)
    )
      return
    if (punch) {
      if (state.locked || alternate) return say('Keep one unlocked take before punching again.', true)
      if (!state.nativeAudio && state.takeRate !== 48000) return say('Punch requires a 48 kHz take.', true)
      if (punch.last > state.completeBars) return say('Choose complete recorded bars for the punch.', true)
    }
    marks.clear()
    const prior = state.held
    const setup = state.mix
    auditionMix.clear()
    const replay = mode === 'replay' || punch ? take : undefined
    const source = replay?.info ?? info
    const held = punch ? prior.map((v, i) => (i === punch.lane ? v : null)) : replay ? clearHolds() : prior
    const idle = () => {
      preferences.disarm()
      midi.close()
      disconnect()
      return {
        replies: emptyDeck(),
        mode: '' as const,
        loading: false,
        peak: 0,
        pending: 0,
        latched: 0,
        order: take?.info.order ?? info.order,
        wave: take?.info.wave ?? info.wave,
        mix: replay ? setup : state.mix,
        held: punch ? clearHolds() : replay ? prior : state.held,
        punchDone: false,
        moves: take?.info.moves ?? 0,
      }
    }
    const fault = (message: string) => {
      marks.clear()
      live = undefined
      update({ ...idle(), ...selected(1), warning: true, message })
    }
    try {
      answers = (mode === 'play' || mode === 'record') && !take && !state.locked ? book.answers() : []
      update({
        replies: emptyDeck(),
        mode,
        loading: true,
        held,
        ...selected(1, source.order[0]),
        order: source.order,
        points: source.points,
        values: source.values,
        wave: source.wave,
        warning: false,
        message: 'Starting the voice…',
        time: 0,
        size: 0,
        misses: null,
        moves: 0,
        confirm: '',
      })
      let generated: { bar: number; notes: Answer['bars'][number] } | undefined
      const budget = panelBudget(state.eco)
      live = perform(
        module,
        replay?.data ?? data,
        mode,
        held,
        frames === 256,
        (r) => {
          if (!r.done) liveInterval = budget.read(performance.now(), r.misses)
          // Cancel a late permission/open result once no new call could
          // launch. Leave an already armed last-bar response visible.
          if (!r.evolution?.from || (r.bar >= source.order.length && !r.midi.armed)) midi.close()
          if (r.generated) generated = { bar: r.bar, notes: r.generated.map(playedStep) }
          const notes = r.done ? undefined : r.answer ? answers[r.answer - 1]?.bars[r.offset] :
            r.evolution?.source === 1 && generated?.bar === r.bar ? generated.notes : undefined
          let roll = notes && answerRolls.get(notes)
          if (notes && !roll) {
            roll = rolls({ patterns: [{ steps: notes }] }, undefined, 1)
            answerRolls.set(notes, roll)
          }
          const position = {
            ...patternView(r.pattern, r.step),
            ...(notes && roll
              ? { notes, labels: roll.labels[0], info: roll.info, chart: roll.chart[0] }
              : {}),
            replies: {
              ...emptyDeck(),
              linked: !!state.replies?.linked,
              conductor: r.conductor,
              midi: r.midi,
              ...(r.evolution ? { evolution: r.evolution } : {}),
              answer: r.answer,
              offset: r.offset,
              next: r.nextAnswer,
              at: r.answerBar,
              count: r.waiting,
            },
            bar: r.bar,
            chainPage: page(r.bar),
            size: r.size,
            misses: r.misses,
            rate: r.rate ?? 48000,
            time: r.frame / (r.rate ?? 48000),
          }
          cancelStart = undefined
          if (r.done) {
            live = undefined
            if (r.timing) {
              passes.push({ ...r.timing, reduced_refresh_reads: budget.reducedReads() })
              if (passes.length > 32) passes.shift()
            }
            let message = 'Pass complete. Play starts from bar one.'
            let warning = false
            if (mode === 'record' || punch) {
              try {
                if (punch && !r.complete) throw Error('Stopped before Out. The source take is unchanged.')
                if (punch && !r.written) throw Error('No turns recorded. The source take is unchanged.')
                if (!r.take || r.overflow) throw Error('Recording exceeded capacity. Try a shorter pass.')
                const captured = inspect(r.take)
                captured.unsaved = true
                if (punch) alternate = take
                take = captured
                graphics.clear()
                checkpoint()
                message = punch
                  ? 'B is the new pass. Listen and switch A / B. Save Take downloads the selected side.'
                  : 'Take ready. Replay it or save it with the performed order.'
              } catch (e) {
                message = nameOf(e)
                warning = true
              }
            }
            update({
              ...position,
              ...(mode === 'record' && take ? selected(r.bar, take.info.order[r.bar - 1], r.step) : {}),
              ...idle(),
              values: (take?.info ?? info).points[r.bar - 1],
              hasTiming: passes.length > 0,
              bankPage: page(take?.info.order[r.bar - 1] ?? r.pattern),
              ...takeState(),
              ...(mode === 'record' &&
              take &&
              state.last > takeState().completeBars &&
              takeState().completeBars > 0
                ? { first: 1, last: takeState().completeBars }
                : {}),
              sideB: punch ? !!alternate : state.sideB,
              warning,
              message,
            })
            if (marks.size) {
              if (take && !warning) finishMoments()
              else {
                marks.clear()
                update({})
              }
            }
          } else {
            update(
              {
                ...position,
                loading: false,
                pending: r.pending,
                latched: r.latched,
                values: r.values,
                ...(replay ? { mix: r.mix.map((v, i) => auditionMix.get(i) ?? v) } : {}),
                peak: r.peak,
                moves: r.written ?? r.moves,
                punchDone: !!r.complete,
                ...(r.complete ? { held: clearHolds() } : {}),
                message: punch
                  ? r.complete
                    ? 'Out reached. Stop to compare, or hear the rest of the take.'
                    : channels[punch.lane].label +
                      '   /   ' +
                      two(punch.first) +
                      '–' +
                      two(punch.last) +
                      '   /   ' +
                      (r.bar < punch.first
                        ? 'Pre-roll. Stage a value now.'
                        : r.written
                          ? 'Recording. Stop before Out to cancel.'
                          : 'Turn the armed knob to begin.')
                  : state.loading
                    ? ''
                    : state.message,
              },
              !state.loading && state.pending === r.pending && state.latched === r.latched,
            )
            if (shortcut && state.mode !== 'record') shortcut = ''
            if (shortcut === 'cue') {
              shortcut = 'arm'
              key('liveEvolve')
            } else if (shortcut === 'arm' && r.evolution?.from) {
              shortcut = ''
              if (state.input.mode !== 'off') return
              key('midiDirect')
              if (!state.input.space) key('midiSpace')
              if (!state.input.memory) key('midiMemory')
              if (!state.input.develop) key('midiDevelop')
              key('midiKeys')
            }
          }
        },
        (pending, ok, bar, answer) => {
          if (!ok) shortcut = ''
          if (answer) {
            if (!ok)
              say('Reply declined. Check slides, remaining bars, queue and free recording slots.', true)
            else say()
            return
          }
          update({
            pending,
            warning: !ok,
            message: ok
              ? ''
              : bar >= info.order.length
                ? 'Last bar. No further launch point.'
                : 'Cannot queue that pattern. Check the slide destination and the loop seam.',
          })
        },
        fault,
        punch,
        state.eco,
        replay ? undefined : setup,
      )
      cancelStart = () => {
        live?.close()
        live = undefined
        update({ ...idle(), ...selected(1), message: 'Stopped.' })
      }
    } catch (e) {
      fault(nameOf(e))
    }
  }
  function stop() {
    midi.close()
    disconnect()
    if (endLoop) {
      const timing = endLoop()
      endLoop = undefined
      if (timing) {
        passes.push(timing)
        if (passes.length > 32) passes.shift()
      }
      if (preview) return leaveMoments()
      update({
        ...selected(review?.anchor ?? state.first),
        mix: beforeLoop,
        mode: '',
        time: 0,
        order: take?.info.order ?? info.order,
        peak: 0,
        loading: false,
        hasTiming: passes.length > 0,
        ...(review
          ? {
              sideB: false,
              wave: review.original.wave,
              swing: review.song.swing,
              patterns: review.song.patterns.length,
              sections: review.original.sections,
              points: review.original.points,
              order: review.original.order,
            }
          : {}),
        message:
          review && state.journal?.activeState !== 'pending'
            ? 'Historical comparison. Close to return to the current version.'
            : review && state.heard === 3
              ? 'Accept the plan or reject it to keep your score.'
              : timing
                ? timing.mode === 'buffer' ? 'Buffered playback ended.' : 'Loop stopped.'
                : state.mode === 'buffer' ? 'Take preparation cancelled.' : 'Loop preparation cancelled.',
      })
      if (review?.passage?.join) {
        const { join, journal } = review.passage
        const m = journal.merge!
        const heard = !!(state.heard & 2)
        review.passage.journal = { ...journal, merge: { ...m, playing: 0,
          heard: heard ? [...new Set([...m.heard, join])] : m.heard } }
        return leaveReview(heard ? 'Transition heard. Check the remaining joins or stage the merge.'
          : 'Play B through the downbeat to check this transition.')
      }
      if (timing && review?.render && state.heard === 3 && state.journal?.activeState === 'pending') {
        const id = review.id
        const plan = book.state.proposals.find((p) => p.id === id)
        if (!plan?.render) {
          try {
            book.change(state.journal, { kind: 'audition', proposal: id, render: review.render })
            update({ journal: historyView(book, state.journal.visible, true, id, '', id) })
            checkpoint()
          } catch (e) {
            update({ heard: 0 })
            failure(e)
          }
        }
      }
      return
    }
    if (cancel) {
      cancel()
      cancel = undefined
      update({ exporting: false, message: 'Export cancelled.' })
    } else if (live && state.loading) {
      cancelStart?.()
    } else if (live && state.mode !== 'stopping') {
      live.stop()
      update({ mode: 'stopping', message: 'Stopping…' })
    }
  }
  function audition(once = false) {
    if (once && (review || alternate || !take)) return
    if (once && take && take.info.frames > 16 * 1024 * 1024) return say('Use Replay for takes above 64 MiB of PCM.', true)
    const { first, last, small } = state
    beforeLoop = state.mix
    const draft = !!review?.passage?.join
    const source = draft ? review!.info : review?.original ?? take?.info ?? info
    const desc = once ? 'Buffered take' : 'Bars ' + two(first) + '–' + two(last)
    const fail = (message: string) => {
      endLoop = undefined
      if (review?.passage?.join) {
        update({mode: '', loading: false})
        leaveReview(message)
        return say(message, true)
      }
      if (review) review.render = null
      update({
        ...selected(first),
        mix: beforeLoop,
        heard: 0,
        mode: '',
        loading: false,
        order: take?.info.order ?? info.order,
        peak: 0,
        message,
        warning: true,
      })
    }
    update({
      ...(draft ? { sideB: true, points: source.points, patterns: review!.candidate.patterns.length } : {}),
      mode: once ? 'buffer' : 'loop',
      loading: true,
      order: source.order,
      message: 'Preparing ' + desc + '…',
      warning: false,
      peak: 0,
      time: 0,
      size: 0,
      misses: null,
    })
    try {
      endLoop = listen(
        module,
        review?.base ?? take?.data ?? data,
        !!take,
        [first, last],
        small,
        (n) => say((once ? 'Preparing take ' : 'Rendering loop ') + n + '%   /   Esc cancels.'),
        (r) =>
          update(
            {
              ...patternView(r.pattern, r.step, !!review && state.sideB),
              bankPage: page(r.pattern),
              bar: r.bar,
              chainPage: page(r.bar),
              ...(review && heardChange(r.time, r.sideSeconds, review.focus, review.duration)
                ? { heard: state.heard | (state.sideB ? 2 : 1) }
                : {}),
              time: r.time,
              peak: r.peak,
              values: r.values,
              mix: r.mix,
              misses: r.misses,
              loading: false,
              message:
                once ? 'Buffered take   /   Stop to edit.' : desc +
                (alternate || review
                  ? '   /   Switch A and B while the loop plays.'
                  : '   /   Buffered loop   /   Stop to edit.'),
            },
            !state.loading,
          ),
        fail,
        review?.data ?? alternate?.data,
        review && !review.passage
          ? (render) => {
              if (!review) return
              const previous = book.state.proposals.find((p) => p.id === review!.id)?.render
              if (previous && (previous.a !== render.a || previous.b !== render.b))
                throw Error('Rendered audio differs from the saved comparison. Review the source version.')
              review.render = render
            }
          : undefined,
        !!review && (!!review.passage || review.focus !== null),
        once ? { ended: stop, eco: state.eco } : undefined,
        draft,
      )
    } catch (e) {
      fail(nameOf(e))
    }
  }
  function pack(loop = false, stems = false, livePack = false) {
    if (cancel) return stop()
    const error = (message: string) => {
      cancel = undefined
      update({ exporting: false, warning: true, message })
    }
    update({ exporting: true, warning: false, message: 'Preparing the WAV and MIDI files…' })
    try {
      cancel = exportZip(
        module,
        take?.data ?? data,
        !!take,
        (n) => say('Rendering ' + n + '%   /   Esc cancels.'),
        (blob) => {
          cancel = undefined
          update({ exporting: false })
          save(
            title() +
              (livePack
                ? '-Live'
                : stems
                  ? '-Stems'
                  : loop
                    ? '-Loop-' + two(state.first) + '-' + two(state.last)
                    : take
                      ? '-Take'
                      : '-Chain') +
              '.zip',
            blob,
            () => update({
                message: livePack
                  ? 'Live ZIP ready. See Live.txt for tempo, stem placement and clip lengths.'
                  : stems
                    ? 'Exported the master and aligned stems. Start all parts at bar one and mute the master.'
                    : loop
                      ? 'Exported the loop WAV, MIDI, markers and source.'
                      : 'Exported WAV, MIDI, bar markers and score' + (take ? ' with the recorded take.' : '.'),
              }),
          )
        },
        error,
        loop ? [state.first, state.last] : undefined,
        stems,
        livePack,
      )
    } catch (e) {
      error(nameOf(e))
    }
  }
  function turnMix(index: number, value: number) {
    if (mixFrozen(state)) return
    const mix = [...state.mix]
    mix[index] = value
    if (state.mode === 'replay') auditionMix.set(index, value)
    live?.mix(index, value)
    update({ mix })
  }
  function resetMix() {
    if (mixFrozen(state)) return
    if (state.mode === 'replay') {
      for (const index of auditionMix.keys()) live?.mix(index, null)
      auditionMix.clear()
      return // The next snapshot contains the actual recorded settings.
    }
    state.mix.forEach((value, i) => {
      if (value !== defaultMix[i]) live?.mix(i, null)
    })
    update({ mix: defaultMix })
  }
  function gesture(index: number, value: number | null) {
    if (state.mode === 'punch' && (state.lane !== index || state.punchDone)) return
    const held = [...state.held]
    held[index] = value
    live?.set(index, value)
    update({
      held,
      lane: index,
      ...(!state.mode && take && !alternate && !state.locked
        ? {
            warning: false,
            message: channels[index].label + ' selected. Punch writes this lane over the marked bars.',
          }
        : !state.mode && !take && !state.locked
          ? {
              message: held.some((v) => v !== null)
                ? 'Write sets this bar. Ramp moves held knobs from In to Out.'
                : '',
              warning: false,
            }
          : {}),
    })
  }
  // Keep the loaded take(s) recoverable before switching the song version.
  function pendingCapture() {
    if (!take && !book.state.versions.find(v => v.id === book.state.head)?.takes) return
    const document = decode(snapshot())
    if (book.version().chain !== document) return { kind: 'capture' as const, document }
  }
  function installBook(next: SongHistory, name: string, restore?: HistoryCommand) {
    const target = restore?.target ?? next.state.head
    const savedVersion = next.version(target)
    const doc = savedVersion.chain ? validate(module, utf8.encode(savedVersion.chain)) : undefined
    const range = next.state.versions.find(v => v.id === target)?.moment
    if (doc && range) Object.assign(doc.p, range, { bar: range.first, step: 1 })
    const bytes = utf8.encode(savedVersion.score)
    if (!doc) engine(module).input(bytes, 0)
    if (restore) {
      const capture = pendingCapture()
      const change = { kind: 'restore' as const, target }
      if (capture) next.change(restore, capture, change)
      else next.change(restore, change)
    }
    if (doc) reopen(doc, false, false, next)
    else load(bytes, name, next)
    update({
      journal: historyView(next, true, !restore && next.state.proposals.length > 0),
      dirty: !!restore,
      message: restore
        ? 'Restored as a new version. Earlier music is still in History.'
        : 'Opened verified song history.',
      warning: false,
    })
    if (restore) checkpoint()
  }
  function journalCommand(cmd: HistoryCommand) {
    const j = state.journal
    if (!j || cmd.left !== j.left || cmd.head !== book.state.head || cmd.tip !== book.state.tip)
      throw Error('History changed. Select again.')
    const { id, target } = cmd
    const pin = { left: j.left, leftLabel: j.leftLabel, leftMoment: !!j.leftMoment }
    if (id === 'pinLeft')
      return update({
        journal: { ...j, left: target, leftMoment: !!j.moment, leftLabel: j.title.slice(0, 28) + ' · ' + target.slice(0, 6) },
      })
    if (id === 'compareBars' && j.moment) {
      favourites.pin(book.state, j.left, target)
      update({})
      return playMoments()
    }
    if (id === 'compareBars' || id === 'findChange') {
      const scene = id === 'findChange' ? j.scenes[0] : undefined
      const pair = book.passage(
        j.left,
        target,
        scene ? [Math.max(1, scene.first - 1), scene.last] : cmd.range,
      )
      if (scene)
        return openPlan('', {
          pair: { ...pair, last: Math.min(pair.common, scene.last + 1) },
          bar: scene.first,
        })
      const bar = pair.changes.find((x) => x.bar >= pair.first && x.bar <= pair.last)?.bar ?? pair.first
      return openPlan('', { pair, bar })
    }
    if (id === 'nextChange' && review?.passage) {
      const { pair, bar } = review.passage
      const scene = j.scenes.find((s) => s.first > bar) ?? j.scenes[0]
      if (scene) {
        leaveReview('')
        return openPlan('', {
          pair: { ...pair, first: Math.max(1, scene.first - 1), last: Math.min(pair.common, scene.last + 1) },
          bar: scene.first,
        })
      }
      const next = (pair.changes.find((x) => x.bar > bar) ?? pair.changes[0]).bar
      leaveReview('')
      return openPlan('', {
        pair: { ...pair, first: Math.max(1, next - 1), last: Math.min(pair.common, next + 1) },
        bar: next,
      })
    }
    if (id === 'history') return update({ journal: { ...j, visible: !j.visible } })
    if (id === 'closePlan') return leaveReview('Returned to the current version.')
    if (id === 'versions' || id === 'proposals')
      return update({ journal: { ...historyView(book, true, id === 'proposals', '', j.name), ...pin } })
    if (id.startsWith('path')) {
      const node = j.timeline[Number(id.at(-1))]
      if (!node || node.id !== target) throw Error('Timeline changed. Select again.')
      return update({ journal: { ...historyView(book, true, node.plan, target, j.name), ...pin }, confirm: '' })
    }
    if (id === 'older' || id === 'newer' || id.startsWith('item')) {
      const entries = j.plans ? book.state.proposals : book.state.versions
      const selected = id.startsWith('item') ? target : entries[j.index + (id === 'older' ? -1 : 1)]?.id
      return update({ journal: { ...historyView(book, true, j.plans, selected, j.name), ...pin } })
    }
    if (id === 'importPlan') {
      reviewOnly = true
      phraseOnly = false
      return chooseFile()
    }
    if (id === 'comparePlan') {
      openPlan(target)
      return checkpoint()
    }
    if (id === 'restoreVersion') return installBook(book, state.name, cmd)
    if (id === 'checkpoint' || id === 'saveHistory') {
      const capture = pendingCapture()
      if (id === 'checkpoint') {
        const mark = { kind: 'checkpoint' as const, name: cmd.name }
        if (capture) book.change(cmd, capture, mark)
        else book.change(cmd, mark)
        update({
          journal: historyView(book, true, false),
          message: 'Checkpoint saved locally. Save History to keep a file.',
          warning: false,
        })
        checkpoint()
        return
      }
      if (capture && !review && !samePerformance()) {
        book.change(cmd, capture)
        update({ journal: historyView(book, true, false) })
        checkpoint()
      }
      return save(title() + '.history.json', book.bundle(), () => {
        book.markSaved()
        saved = data
        if (take) take.unsaved = false
        if (alternate) alternate.unsaved = false
        update({
          journal: { ...state.journal!, unsaved: false },
          dirty: false,
          unsaved: false,
          alternateUnsaved: false,
          message: 'Downloaded the complete history with checkpoints and review decisions.',
          warning: false,
        })
      })
    }
  }
  function mergeCommand(id: string) {
    const j = state.journal
    if (!j?.visible || j.head !== book.state.head || j.tip !== book.state.tip ||
        take || state.locked || state.exporting) return
    const m = j.merge
    if (id === 'mergeStop' && review?.passage?.join) return stop()
    if (review || state.mode || state.loading) return
    const set = (merge: Merge) => update({journal: {...j,merge}, warning:false, message:''})
    if (id === 'mergeOpen' || id === 'mergeClear') return set(startMerge(book.state.proposals, info.order.length))
    if (!m) return
    if (id === 'mergeClose') return update({journal:historyView(book,true,true,j.target,j.name),message:'Draft closed. History unchanged.'})
    const [action, a, b] = id.split('-')
    if (action === 'mergePick') return set(selectScene(m,Number(a),Number(b)))
    if (action === 'mergeFocus' && m.picks.some(p => p.first === Number(a)))
      return set({...m,focus:Number(a)})
    const focus = m.picks.find(p => p.first === m.focus)
    if (!focus || !ready(m)) return
    const join = Number(a)
    const stage = action === 'mergeStage'
    if (stage ? !canStage(m) : action !== 'mergeJoin' || !joins(m).includes(join)) return
    const draft = book.previewMerge(j,focus.first,focus.last,m.picks.map(({proposal,first}) => ({proposal,first})))
    if (stage) return stageReview(utf8.encode(draft.packet))
    // Listen without staging. The current journal stays unchanged until Stage.
    const pair = {...draft, first:join-1, last:join, common:m.bars, global:[], changes:[]}
    openPlan('', { pair, bar:join, join })
    update({journal:{...state.journal!, merge:{...m,playing:join},
      prompt:'Transition ' + (join-1) + ' → ' + join + ' · A current / B draft · Stop after the downbeat.'}})
    audition()
  }
  let confirmTimer = 0
  function key(request: string) {
    if (request === 'perform' || request === 'edit' || request === 'review') {
      if (preview || review || state.journal?.merge) return
      clearTimeout(confirmTimer)
      return update({
        desk: request, confirm: '',
        ...(state.confirm ? { message: '', warning: false } : {}),
      })
    }
    if (request === 'cancelClear' || (request === 'stop' && state.confirm === 'clear')) {
      clearTimeout(confirmTimer)
      return update({ confirm: '', message: 'Take kept.', warning: false })
    }
    if (preview || request.startsWith('moment')) return momentCommand(request)
    if (request.startsWith('merge')) return mergeCommand(request)
    if (state.journal?.merge && !['sideA','sideB','reviewPlay','stop'].includes(request)) return
    const id = review && (request === 'listen' || request === 'play') ? 'reviewPlay' : request
    if (id === 'duetMix') return update({ mixOpen: !state.mixOpen })
    if (id === 'mixReset') return resetMix()
    if (Object.hasOwn(mixButtons, id)) {
      const index = mixButtons[id as keyof typeof mixButtons]
      return turnMix(index, state.mix[index] ? 0 : 1)
    }
    if (id.startsWith('midi')) {
      if (state.bar >= state.order.length && id !== 'midiOff') return
      if (live && state.replies?.evolution?.from && !state.locked && !state.loading && !state.take &&
          (state.mode === 'play' || state.mode === 'record')) midi.press(id)
      return
    }
    const cmd = evolutionPress(state, state.route, id) ?? personalityPress(state, id) ?? chainPress(state, id)
    if (state.confirm) {
      clearTimeout(confirmTimer)
      update({ confirm: '', warning: false, message: '' })
    }
    if (!cmd) return
    if (cmd.kind === 'confirm') {
      update({ confirm: cmd.id, message: cmd.message, warning: true })
      confirmTimer = window.setTimeout(() => {
        if (state.confirm === cmd.id) update({ confirm: '', message: '', warning: false })
      }, 4500)
      return
    }
    if (cmd.kind === 'set')
      return update({
        ...cmd.values,
        ...(cmd.message === undefined ? {} : { message: cmd.message, warning: false }),
      })
    if (cmd.kind === 'personality') return stageReview(book.personality(cmd.draft))
    if (cmd.kind === 'history') return journalCommand(cmd)
    if (cmd.kind === 'review') return decide(cmd.approve, cmd.revision, cmd.pin)
    if (cmd.kind === 'promote') {
      const { first, last, pin } = cmd
      const capture = pendingCapture()
      const promote = { kind: 'promote' as const, first, last }
      if (capture) book.change(pin, capture, promote)
      else book.change(pin, promote)
      installBook(book, state.name)
      update({
        ...selected(first),
        first,
        last,
        dirty: true,
        journal: historyView(book, true, false),
        message: 'Bars ' + first + '–' + last + ' promoted. Restore Session from History for exact replay.',
      })
      checkpoint()
      return
    }
    if (cmd.kind === 'launch') return launch(cmd)
    if (cmd.kind === 'cue') {
      if (cmd.mode === 4) return cut()
      if (cmd.mode === 6 && !state.mixOpen) update({ mixOpen: true })
      if (cmd.mode !== 5 && cmd.mode !== 6) disconnect()
      if (cmd.mode === 0 || cmd.mode === 2 || cmd.mode === 3) midi.close()
      return live?.cue(cmd.mode, cmd.pattern)
    }
    if (id === 'clearReplies') return cut()
    if (id === 'linkReplies') return void link()
    if (id === 'loadReplies') return void loadReplies()
    if (id.startsWith('reply')) {
      const index = Number(id.slice(-1))
      disconnect()
      return live?.answer(index + 1, answers[index].packet)
    }
    if (cmd.kind === 'edit') {
      const { bar, pattern, step, seed } = cmd.cursor
      edit(cmd.action, bar, pattern, step, seed, cmd.message, snap(), cmd.revision, cmd.pin)
      if (cmd.range) update(cmd.range)
      if (cmd.release) update({ held: clearHolds() })
      if (cmd.action.op === 'section' && cmd.action.name)
        update({
          sectionName: sectionNames[(sectionNames.indexOf(cmd.action.name) + 1) % sectionNames.length],
        })
      return
    }
    if (cmd.kind === 'select') {
      const { target, index } = cmd
      if (target === 'page') return update({ bankPage: index })
      if (target === 'pad') return update({ ...patternView(index, 1), message: '', warning: false })
      if (target === 'bar') return update({ ...selected(index), message: '', warning: false })
      if (target === 'step')
        return update({ ...patternView(state.pattern, index), message: '', warning: false })
      const part = state.sections.find((s) => s.first === index)
      if (part)
        update({
          ...selected(part.first),
          first: part.first,
          last: part.last,
          warning: false,
          message: part.name + ' selected. Listen loops the section. Loop ZIP saves this range.',
        })
      return
    }
    if (id === 'stop' || (id === 'listen' && endLoop)) return stop()
    if (review) {
      if (id === 'reviewPlay') return endLoop ? stop() : audition()
      if (endLoop && !state.loading && (id === 'sideA' || id === 'sideB')) {
        const sideB = id === 'sideB'
        if (sideB === state.sideB) return
        const src = sideB ? review.info : review.original
        endLoop.swap()
        const pattern = src.order[state.bar - 1]
        update({
          sideB,
          wave: src.wave,
          swing: (sideB ? review.candidate : review.song).swing,
          order: src.order,
          sections: src.sections,
          points: src.points,
          patterns: (sideB ? review.candidate : review.song).patterns.length,
          bankPage: page(pattern),
          ...patternView(pattern, state.step, sideB),
        })
      }
      return
    }
    if ((id === 'sideA' || id === 'sideB') && take && !live && !cancel && !state.loading) {
      const sideB = id === 'sideB'
      if (sideB === state.sideB) return
      const example = state.demoB && !endLoop
      if (example) alternate = inspect(utf8.encode(__CHAIN_PUNCH__))
      if (!alternate) return
      const old = take
      take = alternate
      alternate = old
      endLoop?.swap()
      update({
        ...takeState(),
        sideB,
        held: clearHolds(),
        ...(!endLoop ? { values: take.info.points[state.bar - 1] } : {}),
        ...(example ? { first: 5, last: 12, lane: 0, ...selected(5) } : {}),
        warning: false,
        message: endLoop
          ? 'Switch A and B while the loop plays.'
          : 'Press Listen to compare both takes on the same clock.',
      })
      return
    }
    if (endLoop || state.loading || (cancel && id !== 'pack')) return
    if (id === 'reset') {
      if (state.mode === 'punch') return gesture(state.lane, null)
      for (let i = 0; i < 5; i++) live?.set(i, null)
      return update({ held: clearHolds() })
    }
    if (live) return
    if (id === 'project') {
      return save(title() + '.project.json', snapshot(), () => {
        saved = data
        if (take) take.unsaved = false
        if (alternate) alternate.unsaved = false
        update({
          dirty: false,
          unsaved: false,
          alternateUnsaved: false,
          message: 'Downloaded the project with its score, takes and clipboard.',
          warning: false,
        })
      })
    }
    if (id === 'recover') {
      return void recover()
    }
    if (id === 'loadReview' && !take && !state.locked) {
      reviewOnly = true
      phraseOnly = false
      return chooseFile()
    }
    if (id === 'agent') {
      load(sectionsDemo, 'Pressure Sections')
      return stageReview(utf8.encode(__CHAIN_REVIEW__))
    }
    if (id === 'pack') return pack()
    if (id === 'liveZip') return pack(false, true, true)
    if (id === 'stems') return pack(false, true)
    if (id === 'sections') return update({ expanded: !state.expanded })
    if ((id === 'prevSection' || id === 'nextSection') && state.sections.length) {
      const parts = state.sections
      const target =
        id === 'prevSection'
          ? ([...parts].reverse().find((s) => s.first < state.first) ?? parts[parts.length - 1])
          : (parts.find((s) => s.first > state.first) ?? parts[0])
      key('span' + target.first)
      requestAnimationFrame(() => {
        document.querySelector('.sectionMap .span' + target.first)?.scrollIntoView({ block: 'nearest' })
      })
      return
    }
    if (id === 'sectionName')
      return update({
        sectionName: sectionNames[(sectionNames.indexOf(state.sectionName) + 1) % sectionNames.length],
      })
    if (id === 'capture' || id === 'captureAll') return capture(id === 'captureAll')
    if (id === 'savePhrase' && phrase) {
      return save(title() + '-Motion.phrase.json', phrase, () => {
        say('Saved the phrase. Load it in any arrangement.')
      })
    }
    if (id === 'loadPhrase') {
      reviewOnly = false
      phraseOnly = true
      return chooseFile()
    }
    if (id === 'buffer') return audition(true)
    if (id === 'listen') return audition()
    if (id === 'loopZip') return pack(true)
    if (id === 'keep' && alternate) {
      alternate = undefined
      checkpoint()
      return update({
        ...takeState(),
        sideB: false,
        held: clearHolds(),
        message: 'Selected take kept as A. Ready for another punch.',
        warning: false,
      })
    }
    if (id === 'takeScore' && take) {
      const h = engine(module)
      h.input(take.data, 1)
      const score = h.takeScore(state.first, state.last)
      return save(title() + '-Points-' + two(state.first) + '-' + two(state.last) + '.json', score, () => {
        say(
          'Downloaded an editable score with all five downbeat lanes. Open it to edit. The take keeps the exact gestures.',
        )
      })
    }
    if (id === 'timing' && passes.length) {
      return save('ACID-PAL-Timing.json', utf8.encode(timingReport()), () => {
        say('Downloaded timing for ' + passes.length + (passes.length === 1 ? ' pass.' : ' passes.'))
      })
    }
    if (id === 'jam') {
      const session = songHistory(module, harmonica)
      const base = session.version().score
      session.change(session.state, { kind: 'checkpoint', name: 'original' })
      for (const plan of __CHAIN_JAM__) {
        session.change(session.state, { kind: 'stage', packet: JSON.stringify({ ...plan, base }) })
      }
      session.markSaved()
      load(harmonica, 'The Harmonica · Jam 01', session)
      return say(
        'Three phrase ideas. Pick a plan, then A/B Review and Listen. Later keeps all three pending.',
      )
    }
    if (id === 'harmonica' || id === 'open' || id === 'demo' || id === 'example' || id === 'song') {
      if (id === 'open') {
        reviewOnly = false
        phraseOnly = false
        return chooseFile()
      }
      if (id === 'harmonica') {
        load(harmonica, 'The Harmonica')
        return say(
          'AP-001 · 142 BPM. Open History for the Pattern 13 A/B reviews or press Play for the full piece.',
        )
      }
      if (id === 'song') return load(sectionsDemo, 'Pressure Sections')
      if (id === 'demo') return load(demo, 'Pressure Evolution')
      return load(demoTake, 'Pressure Chain')
    }
    if (id === 'score') {
      return save(title() + '.json', data, () => {
        saved = data
        update({ dirty: false, message: 'Downloaded the editable score.', warning: false })
      })
    }
    if (id === 'save' && take) {
      return save(title() + '.take.json', take.data, () => {
        if (take) take.unsaved = false
        update({
          unsaved: false,
          message: 'Downloaded the take with its score, controls and any Direct performance.',
          warning: false,
        })
      })
    }
    if (id === 'clear' && take) {
      // Persist the complete pair in the journal before releasing either side.
      // A failed validation or full journal throws while the originals are intact.
      const current = book.version().chain
      const capture = !samePerformance() && !archivedTakes(current, decode(take.data), alternate ? decode(alternate.data) : null)
        ? pendingCapture() : undefined
      if (capture) book.change(book.state, capture)
      const journal = capture ? historyView(book, !!state.journal?.visible, false) : state.journal
      take = undefined
      alternate = undefined
      checkpoint()
      return update({
        ...takeState(),
        ...selected(state.bar),
        ...(journal ? { journal } : {}), sideB: false,
        message: 'Take kept in History. Ready for a new pass. Export History to keep a file.',
      })
    }
    if (id === 'eco')
      return update({
        eco: !state.eco,
        warning: false,
        message: state.eco
          ? 'Full panel refresh.'
          : state.nativeAudio
            ? 'Eco reduces screen updates. The Core Audio buffer request is unchanged.'
            : 'Eco reduces refreshes and requests 512 output frames. Live turns and cues stay active.',
      })
    if (id === 'back' || id === 'forward') {
      const chainPage = state.chainPage + (id === 'back' ? -1 : 1)
      if (chainPage >= 0 && chainPage * 16 < info.order.length) update({ chainPage })
      return
    }
    if (id === 'undo') return restore(history, future)
    if (id === 'redo') return restore(future, history)
    if (id === 'assign') return say('This bar already plays pattern ' + two(state.pattern) + '.')
    if (id === 'curve') {
      const curve = curves[(curves.indexOf(state.curve) + 1) % curves.length]
      return update({
        curve,
        warning: false,
        message: 'Ramp shape is ' + curve.replace('_', ' ') + '. Hold knobs, then press Ramp.',
      })
    }
    if (id === 'paste' && phrase) {
      const { bar, pattern, step, seed, first, last } = state
      edit(
        { op: 'paste', first, last, phrase: decode(phrase) },
        bar,
        pattern,
        step,
        seed,
        'Applied the phrase to bars ' +
          two(first) +
          '–' +
          two(last) +
          '. Other lanes and notes are unchanged.',
      )
      return update({ held: clearHolds() })
    }
  }
  const send = (action: Action) => {
    if (transferring && !(action._tag === 'Key' && action.id === 'stop')) return
    try {
      if ((preview || state.journal?.merge) && action._tag !== 'Key') return
      if (action._tag === 'Key') key(action.id)
      else if (action._tag === 'Mix') turnMix(action.index, action.value)
      else if (action._tag === 'Name') {
        const patch = historyName(state, action.value)
        if (!patch) return
        update(patch)
        if (action.submit) key('checkpoint')
      } else {
        const cmd = chainGesture(state, action)
        if (cmd?.kind === 'voice') gesture(cmd.index, cmd.value)
      }
    } catch (e) {
      failure(e)
    }
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.matches('input,textarea,select'))) return
      if (e.key === 'Escape' && document.body.classList.contains('acidProjecting')) return
      if (midi.keyboard(e)) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      // Leave focused controls to Effect Knobs. The projector is itself a
      // button, but its Space shortcut always runs the current transport.
      if (e.key === ' ' && e.target instanceof HTMLElement) {
        const role = e.target instanceof HTMLButtonElement ? 'button' : e.target.getAttribute('role') ?? ''
        if (controlOwnsSpace(role, e.target.matches('.acidStage'))) {
          if (role === 'slider') e.preventDefault()
          return
        }
      }
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      let id = k === 'escape' ? 'stop' : k === 't' ? 'replay' : k === ' ' ? 'play' : ''
      if (k === 'r') id = e.shiftKey ? 'jamKeys' : 'record'
      if (k === 'i') id = 'inPoint'
      if (k === 'o') id = 'outPoint'
      if (k === '[') id = 'prevSection'
      if (k === ']') id = 'nextSection'
      if (k === 's') id = 'sections'
      if (k === 'l') id = 'listen'
      if (k === 'p') id = 'punch'
      if (k === 'a') id = 'sideA'
      if (k === 'b') id = 'sideB'
      if (k === ' ' && (live || endLoop || cancel)) id = 'stop'
      if (/^Digit[1-8]$/.test(e.code))
        id = 'pad' + (state.bankPage * 16 + Number(e.code.at(-1)) + (e.shiftKey ? 8 : 0))
      if (!id) return
      e.preventDefault()
      e.stopPropagation()
      send(Action.Key({ id }))
    },
    true,
  )
  // Release even if focus moved to another control while a key was held.
  window.addEventListener('keyup', e => { midi.keyboard(e) }, true)
  window.addEventListener('blur', e => midi.release(e.timeStamp))
  window.addEventListener('pagehide', () => midi.close())
  document.addEventListener('visibilitychange', e => { if (document.hidden) midi.release(e.timeStamp) })
  window.addEventListener('beforeunload', (event) => {
    if (
      state.dirty ||
      state.journal?.unsaved ||
      state.unsaved ||
      alternate?.unsaved ||
      state.mode === 'record' ||
      state.mode === 'punch'
    ) {
      event.preventDefault()
      event.returnValue = true
    }
  })
  return { send, initial: state }
}

const mount = document.querySelector<HTMLElement>('#app')!
// Effect Knobs uses the lower end of a unipolar arc as its reset detent.
// Suppress that gesture only for gain. Endpoints, fine control and Reset Mix remain available.
window.addEventListener('dblclick', event => {
  if (event.target instanceof Element && event.target.closest('.mixLevel .dial')) {
    event.preventDefault()
    event.stopPropagation()
  }
}, true)
WebAssembly.compile(Uint8Array.from(atob(__CHAIN_WASM__), (c) => c.charCodeAt(0)))
  .then((module) => {
    Effect.gen(function* () {
      const tube = screen()
      const { send, initial } = controller(module, (s) => {
        root.setProps(s)
        tube.update(s)
      })
      const root = yield* BrowserHost.mountEffect(Studio, initial, mount, { onEmit: send })
      tube.update(initial)
      const display = mount.querySelector<HTMLElement>('.acidTube')
      if (display) yield* tube.run(display)
      yield* Effect.never
    }).pipe(Effect.scoped, Effect.runFork)
  })
  .catch(() => {
    mount.textContent = 'Open the downloaded HTML in a current browser with WebAssembly enabled.'
  })
