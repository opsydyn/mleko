import { BrowserHost } from 'effect/ui/html'
import { Effect } from 'effect'
import { Audition, type Region } from './variation-audio.ts'
import { type Score, rolls } from './variation-roll.ts'
import { Action, Studio, defaults, nextBar, type State } from './variation-view.ts'

declare const __STUDIO_WASM__: string
declare const __STUDIO_WORKER__: string
declare const __STUDIO_BASE__: string
declare const __STUDIO_REVIEW__: string
declare const __STUDIO_KEY__: string

type Archive = { base: string; history: string[] }
type Variation = { kind: 'vary'; seed: number; octave: number; accent: number; slide: number; gate: number }
type Review = {
  agent: { actor: string; operation_id: string; note?: string } | null
  edits: Record<number, Variation | { kind: string }>
  archive: Archive
  names: string[]
  selected: string | null
  source_revision: number | null
  main: string
  candidate: string | null
  changes: { pattern: number; bars: number[]; steps: { step: number }[] }[]
  previous: number | null
  restored: boolean
  conflict: string | null
  order: number[]
  clock: number[]
}
type Settings = {
  seed: number
  amounts: readonly number[]
  focus: number
  savedSeed?: number
  queue?: string[]
}
type Result = {
  loop?: Region
  view: Review
  audio: Float32Array[]
  target: number | null
  settings?: Settings
  queue?: string[]
}
function valid(s?: Settings): s is Settings {
  return (
    !!s &&
    Array.isArray(s.amounts) &&
    s.amounts.length === 4 &&
    s.amounts.every((n) => Number.isInteger(n) && n >= 0 && n <= 100) &&
    Number.isInteger(s.seed) &&
    s.seed >= 0 &&
    s.seed < 10000 &&
    Number.isInteger(s.focus) &&
    (s.savedSeed === undefined || Number.isInteger(s.savedSeed))
  )
}
const storageKey = 'acid-pal.variations.1' + (__STUDIO_KEY__ ? '.' + __STUDIO_KEY__ : '')

function recipe(view: Review, pattern: number) {
  const edit = view.edits[pattern]
  if (!view.agent || !edit || edit.kind !== 'vary' || !('seed' in edit) || edit.seed > 9999) return {}
  return { seed: edit.seed, amounts: [edit.octave, edit.accent, edit.slide, edit.gate] }
}
function reviewOrder(view: Review, queue?: string[]) {
  return Array.isArray(queue) ? [...new Set(queue.filter((n) => view.names.includes(n)))].slice(0, 3) : []
}
const initial: State = {
  playing: false,
  peak: 0,
  busy: true,
  ready: false,
  b: false,
  bpm: 142,
  bar: 1,
  step: 1,
  focus: 1,
  patterns: [1, 2],
  wave: 'saw',
  revision: 0,
  names: [],
  selected: '',
  agent: '',
  note: '',
  looping: false,
  approved: false,
  allowed: false,
  undo: false,
  restored: false,
  target: -22,
  amounts: defaults,
  seed: 303,
  message: 'Preparing the comparison…',
  warning: false,
  chart: [],
  labels: [],
  changes: [],
  affected: [],
  count: 0,
  inspect: 0,
  info: '',
  dirty: false,
  temporary: false,
  locked: false,
}
const base: Archive = { base: __STUDIO_BASE__, history: [] }

function controller(show: (s: State) => void) {
  const player = new Audition()
  let state = initial
  let view: Review | undefined
  let main: Score, candidate: Score | undefined
  let region: Region | undefined
  let fullTarget = initial.target
  let queue: string[] = []
  let pending = ''
  let info: string[] = []
  let timer = 0
  let savedSeed: number | undefined
  let lastStored: string | null = null
  let protectStorage = false
  let displayed = 0
  const cache = new Map<number, ReturnType<typeof rolls>>()
  const workerUrl = URL.createObjectURL(new Blob([__STUDIO_WORKER__], { type: 'text/javascript' }))
  const worker = new Worker(workerUrl)
  URL.revokeObjectURL(workerUrl)
  let wasm: Uint8Array | undefined = Uint8Array.from(atob(__STUDIO_WASM__), (c) => c.charCodeAt(0))

  function update(patch: Partial<State>) {
    state = { ...state, ...patch }
    show(state)
  }
  function message(text: string, warning = false) {
    update({ message: text, warning })
  }
  function fail(text: string) {
    update({ busy: false, message: text, warning: true, approved: false })
  }
  function tick() {
    if (!view) return
    const frame = player.frame
    let lo = 0,
      hi = view.clock.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (frame < view.clock[mid]) hi = mid
      else lo = mid
    }
    const bar = (Math.floor(lo / 16) % view.order.length) + 1,
      step = (lo % 16) + 1
    const pattern = view.order[bar - 1]
    const peak = player.peak
    if (displayed !== pattern) {
      let roll = cache.get(pattern)
      if (!roll) {
        roll = rolls(main, candidate, pattern)
        cache.set(pattern, roll)
      }
      displayed = pattern
      info = roll.info
      const changes = view.changes.find((c) => c.pattern === pattern)?.steps.map((c) => c.step) ?? []
      update({
        bar,
        step,
        peak,
        chart: roll.chart,
        labels: roll.labels,
        info: info[state.inspect - 1] ?? '',
        changes,
      })
    } else update({ bar, step, peak })
  }
  function cue(bar: number, loop = state.looping) {
    if (!view || bar < 1 || bar > view.order.length) return
    const looping = loop && bar >= state.affected[0] && bar <= state.affected[state.affected.length - 1]
    player.cue(view.clock[(bar - 1) * 16], looping ? region : undefined)
    if (looping !== state.looping)
      update({ looping, target: looping ? (region?.target ?? fullTarget) : fullTarget })
    tick()
  }
  function preferences() {
    return { seed: state.seed, amounts: state.amounts, focus: state.focus, savedSeed, queue }
  }
  function persist() {
    if (!view) return
    try {
      // Never knowingly replace a newer session from another tab or a damaged save.
      if (protectStorage || localStorage.getItem(storageKey) !== lastStored) {
        protectStorage = true
        return update({
          temporary: true,
          warning: true,
          message: 'Local save changed or unreadable. Use Save ZIP to keep this session.',
        })
      }
      const text = JSON.stringify({ archive: view.archive, name: view.selected, settings: preferences() })
      localStorage.setItem(storageKey, text)
      lastStored = text
      if (state.temporary) update({ temporary: false })
    } catch {
      update({
        temporary: true,
        warning: true,
        message: 'Browser storage unavailable. Use Save ZIP to keep this session.',
      })
    }
  }
  function receive({ view: next, audio, target, loop, settings, queue: submitted }: Result) {
    const action = pending
    const opening = !view || action === 'open'
    const previous = view
    const chosen = next.selected ?? ''
    const canMerge = !!chosen && !next.conflict
    const selectB = !!chosen && (action === 'review' || action === 'generate')
    const accepted = action === 'merge'
    const before = JSON.parse(next.main) as Score
    if (action === 'open') {
      queue = reviewOrder(next, submitted ?? settings?.queue)
      play(true)
      const controls = valid(settings) ? settings : { ...initial, focus: next.order[0] }
      state = { ...state, seed: controls.seed, amounts: controls.amounts, focus: controls.focus }
      savedSeed = valid(settings) ? settings.savedSeed : undefined
    }
    const affected = next.changes.flatMap((c) => c.bars).sort((a, b) => a - b)
    const agent = next.agent?.note && affected.length ? next.agent.actor : ''
    const looping = !!agent && (opening || !state.agent || state.looping)
    if (agent && (opening || action === 'review')) {
      const first = next.order[affected[0] - 1]
      state = { ...state, focus: first, ...recipe(next, first) }
      savedSeed = undefined
    }
    const focus = next.order.includes(state.focus) ? state.focus : next.order[0]
    const focusBar = next.order.indexOf(focus)
    // Preserve phase during playback, including when rendering a fresh batch.
    let cueBar: number | undefined
    if (opening) cueBar = looping ? affected[0] - 1 : 0
    else if (!player.playing && action === 'generate') cueBar = focusBar
    else if (!player.playing && action === 'review' && affected.length) cueBar = affected[0] - 1
    if (action === 'generate' || action === 'demo') savedSeed = state.seed
    if (accepted || action === 'restore') savedSeed = undefined
    const count = next.changes.reduce((n, r) => n + r.steps.length, 0)
    const same = next.conflict && count === 0
    const added = next.names.length - (previous?.names.length ?? 0)
    function status() {
      if (accepted) return 'Merged ' + chosen + ' into main. Undo restores the previous line.'
      if (action === 'restore') return 'Restored the earlier line as a new revision.'
      if (same) return 'This branch already matches main.'
      if (next.conflict) return 'Source only. ' + next.conflict.replace(/\.?$/, '.')
      if (before.locked) return 'Locked score. Playback and export are available.'
      if (action === 'generate')
        return (
          added + (added === 1 ? ' new branch.' : ' new branches.') + ' Compare A and B before approval.'
        )
      if (canMerge) return 'Compare A and B, then approve a take to merge it.'
      return 'Turn the dials and generate variations from main.'
    }
    region = loop
    fullTarget = target
    player.load(
      audio,
      Number(selectB),
      cueBar === undefined ? undefined : next.clock[cueBar * 16],
      looping ? region : undefined,
    )
    main = before
    candidate = next.candidate ? JSON.parse(next.candidate) : undefined
    view = next
    cache.clear()
    displayed = 0
    state = {
      ...state,
      busy: false,
      ready: true,
      b: selectB,
      target: looping ? (region?.target ?? target) : target,
      peak: 0,
      patterns: view.order,
      focus,
      bpm: main.bpm,
      wave: main.patch.wave,
      revision: main.revision,
      names: [
        ...queue.filter((n) => next.names.includes(n)),
        ...view.names.filter((n) => !queue.includes(n)),
      ],
      agent,
      note: next.agent?.note ?? '',
      looping,
      selected: chosen,
      approved: false,
      allowed: canMerge,
      undo: next.previous !== null,
      restored: next.restored,
      locked: main.locked,
      inspect: 0,
      count,
      affected,
      message: status(),
      warning: !!next.conflict && !same && !accepted,
      dirty: false,
    }
    tick()
    persist()
  }
  function request(kind: string, action: object, archive = view?.archive ?? base, file?: Uint8Array) {
    pending = kind
    const message =
      kind === 'merge'
        ? 'Merging approved take…'
        : kind === 'generate'
          ? 'Rendering variations…'
          : 'Rendering A and B locally…'
    update({ busy: true, message, warning: false, approved: false })
    worker.postMessage({ archive, action, file, wasm })
    wasm = undefined
  }
  function generate(demo = false) {
    if (!demo && !state.dirty && savedSeed === state.seed)
      state = { ...state, seed: (state.seed + 3) % 10000 }
    const [octave, accent, slide, gate] = state.amounts
    request(
      demo ? 'demo' : 'generate',
      {
        kind: 'generate',
        expected: demo ? 0 : state.revision,
        pattern: state.focus,
        seed: state.seed,
        octave,
        accent,
        slide,
        gate,
      },
      demo ? base : view?.archive,
    )
  }
  worker.onerror = () => fail('Could not load the variation engine. Reopen the HTML in a current browser.')
  worker.onmessage = ({ data }) => {
    if (data.error) {
      if (pending === 'resume' && !view) {
        protectStorage = true
        state = initial
        queue = []
        starter()
        return
      }
      return fail(data.error)
    }
    if (data.bytes) {
      const link = document.createElement('a')
      link.download = 'ACID-PAL-r' + state.revision + '.zip'
      link.href = URL.createObjectURL(new Blob([data.bytes], { type: 'application/zip' }))
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      update({ busy: false, message: 'Project, scores, MIDI and matched WAVs exported.', warning: false })
      return
    }
    receive(data)
  }
  function open() {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.accept = '.zip,.json,application/zip,application/json'
    picker.onchange = async () => {
      const file = picker.files?.[0]
      if (!file || state.busy) return
      if (file.size > 96 * 1024 * 1024) return fail('Choose a score or project ZIP up to 96 MiB.')
      update({ busy: true, approved: false })
      try {
        request('open', { kind: 'review' }, base, new Uint8Array(await file.arrayBuffer()))
      } catch {
        fail('Could not read the project. The current session is unchanged.')
      }
    }
    picker.click()
  }
  function play(stop: boolean) {
    window.clearInterval(timer)
    if (player.playing || state.playing || stop) {
      player.stop(!stop)
      update({ playing: false })
      tick()
    } else {
      update({ playing: true })
      void player
        .play()
        .then(() => {
          if (player.playing) timer = window.setInterval(tick, 45)
        })
        .catch(() => {
          update({ playing: false })
          message('Cannot open a 48 kHz audio output.', true)
        })
    }
  }
  function send(action: Action) {
    if (action._tag === 'Turn') {
      const amounts = [...state.amounts]
      if (state.busy || amounts[action.index] === action.value) return
      amounts[action.index] = action.value
      update({
        amounts,
        dirty: true,
        approved: false,
        warning: false,
        message: 'Generate to hear the edits, or select a saved take.',
      })
      return
    }
    const id = action.id
    if (id === 'open' && !state.busy) return open()
    if (!view) return
    if (id === 'play' || id === 'stop') return play(id === 'stop')
    if (id === 'A' || id === 'B') {
      if (id === 'B' && !candidate) return
      player.select(Number(id === 'B'))
      update({ b: id === 'B' })
      return
    }
    if (id.startsWith('step')) {
      const n = Number(id.slice(4))
      return update({ inspect: state.inspect === n ? 0 : n, info: info[n - 1] ?? '' })
    }
    if (state.busy) return
    const move = id.endsWith('Up') ? 1 : -1
    if (id === 'jump' && state.affected.length) return cue(nextBar(state))
    if (state.agent && id === 'loop') return cue(state.affected[0], true)
    if (state.agent && id === 'full') return cue(1, false)
    if (state.agent && id === 'range') return send(Action.Key({ id: state.looping ? 'full' : 'loop' }))
    if (id.startsWith('seed')) {
      return update({
        seed: (state.seed + move + 10000) % 10000,
        dirty: true,
        approved: false,
        warning: false,
        message: 'Generate to use the new seed.',
      })
    }
    if (id.startsWith('pattern')) {
      const list = [...new Set(view.order)]
      const focus = list[(list.indexOf(state.focus) + move + list.length) % list.length]
      update({
        focus,
        ...recipe(view, focus),
        dirty: true,
        approved: false,
        inspect: 0,
        warning: false,
        message: 'Generate to vary pattern ' + focus + ' on each occurrence.',
      })
      cue(view.order.indexOf(focus) + 1)
      return
    }
    if (id === 'generate' && !state.locked) return generate()
    if (id.startsWith('take') || id === 'prev' || id === 'next') {
      const page = 3 * Math.floor(Math.max(0, state.names.indexOf(state.selected)) / 3)
      const name = state.names[page + (id === 'prev' ? -3 : id === 'next' ? 3 : Number(id.slice(4)))]
      if (!name) return
      if (name === state.selected && !state.dirty) return send(Action.Key({ id: 'B' }))
      return request('review', { kind: 'review', name })
    }
    if (id === 'approve' && state.allowed && !state.dirty) {
      const approved = !state.approved
      if (approved) {
        player.select(1)
        update({ b: true })
      }
      return update({
        approved,
        warning: false,
        message: approved
          ? 'Merge ' + state.selected + ' into main R' + state.revision + '? Press Merge to confirm.'
          : 'Approval cleared.',
      })
    }
    if (id === 'merge' && state.approved && state.allowed)
      return request('merge', {
        kind: 'merge',
        expected: state.revision,
        source: view.selected,
        source_revision: view.source_revision,
      })
    if (id === 'undo' && view.previous !== null)
      return request('restore', { kind: 'restore', expected: state.revision, to: view.previous })
    if (id === 'save') {
      pending = 'save'
      update({ busy: true, message: 'Packing project…' })
      worker.postMessage({ save: true, settings: preferences() })
    }
  }
  const hotkeys: Record<string, string> = {
    ' ': 'play',
    escape: 'stop',
    a: 'A',
    b: 'B',
    l: 'range',
    '1': 'take0',
    '2': 'take1',
    '3': 'take2',
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
      const id = hotkeys[e.key.toLowerCase()]
      if (!id || (id === 'range' && !state.agent)) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) send(Action.Key({ id }))
    },
    true,
  )
  function starter() {
    if (__STUDIO_REVIEW__)
      return request('open', { kind: 'review' }, base, new TextEncoder().encode(__STUDIO_REVIEW__))
    generate(true)
  }
  const start = () => {
    try {
      lastStored = localStorage.getItem(storageKey)
      if (lastStored !== null) {
        const saved = JSON.parse(lastStored)
        if (saved?.archive && valid(saved.settings)) {
          const { amounts, seed, focus } = saved.settings
          state = { ...state, amounts, seed, focus }
          savedSeed = saved.settings.savedSeed
          if (Array.isArray(saved.settings.queue)) queue = saved.settings.queue.slice(0, 3)
          return request('resume', { kind: 'review', name: saved.name }, saved.archive)
        }
        protectStorage = true
      }
    } catch {
      protectStorage = true
    }
    starter()
  }
  return { send, start }
}

Effect.gen(function* () {
  const host = controller((s) => root.setProps(s))
  const root = yield* BrowserHost.mountEffect(
    Studio,
    initial,
    document.querySelector<HTMLElement>('#app')!,
    { onEmit: host.send },
  )
  host.start()
  yield* Effect.never
}).pipe(Effect.scoped, Effect.runFork)
