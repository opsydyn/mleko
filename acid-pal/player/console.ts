import { channels } from "./channels.ts"
import { compileSynth, prepareAudio } from "./audio.ts"
import { chooseJson, downloadJson, exportPair, lastMotion, persist, readBank, readPatch, savePatch, storeMotion } from "./files.ts"
import { Bank, Cell, Pattern, factory, letter, maxBars, nativeLine, parseBank, writeSlot } from "./patterns.ts"
import { demoMotion, motionLine, parseMotion, vary, type Motion, type Scene, type Take } from "./motion.ts"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"

declare const __DEMO__: unknown
declare const __SCORE__: {
  frames: number
  fitted: boolean
  bpm: number
  swing: number
  drive: number
  bars: readonly { frame: number, values: readonly number[], accented: boolean, ordinary: boolean, cells: readonly Cell[] }[]
  waves: readonly { low: readonly number[], high: readonly number[] }[]
}

export const score = __SCORE__
export { channels }

export const Action = UiSchema.TaggedEnum({
  Key: { id: Schema.Literals(["play", "stop", "repeat", "pair", "alternate", "A", "B", "saw", "square", "reset",
    "record", "replay", "export", "load", "filter", "accent", "blind", "store", "recall", "edit"]) },
  Motion: { id: Schema.Literals(["motionRec", "motionReplay", "motionDemo", "motionSave", "motionOpen",
    "motionZip", "vary", "keep", "revert"]) },
  Pad: { slot: Schema.Number },
  Memory: { id: Schema.Literals(["copy", "chain", "back", "run", "saveBank", "openBank", "line", "bounce"]) },
  Step: { index: Schema.Number },
  Edit: { id: Schema.Literals(["lower", "higher", "down", "up", "shorter", "longer", "emphasis",
    "slide", "rest", "tie", "undo"]) },
  Turn: { index: Schema.Number, value: Schema.Number },
  Hold: { index: Schema.Number },
  Cue: { bar: Schema.Number },
})
type Action = typeof Action.Type

export const State = Schema.Struct({
  playing: Schema.Boolean, repeat: Schema.Literals([0, 1, 2, 3]), revised: Schema.Boolean, square: Schema.Boolean,
  frame: Schema.Number, peak: Schema.Number, values: Schema.Array(Schema.Number),
  held: Schema.Array(Schema.NullOr(Schema.Number)), loading: Schema.Boolean, error: Schema.String,
  mode: Schema.Number, count: Schema.Number, length: Schema.Number, takeBar: Schema.Number,
  accent: Schema.Boolean, blind: Schema.Boolean, exporting: Schema.Boolean, notice: Schema.String,
  editing: Schema.Boolean, editBar: Schema.Number, cursor: Schema.Number, step: Schema.Number,
  scratch: Pattern, bank: Bank, storage: Schema.String, slot: Schema.Number, queued: Schema.Number,
  position: Schema.Number, order: Schema.Array(Schema.Number), draft: Schema.NullOr(Schema.Array(Schema.Number)),
  copy: Schema.NullOr(Pattern), replace: Schema.Number, incoming: Schema.NullOr(Bank),
  pass: Schema.Literals([0, 1, 2]), waiting: Schema.Boolean, motionFrames: Schema.Number,
  motionCount: Schema.Number, seed: Schema.Number, changed: Schema.Array(Schema.Number),
  baseLatency: Schema.Number, underruns: Schema.NullOr(Schema.Number),
})
export type State = typeof State.Type
const emptySelection = { seed: 0, changed: [], slot: 0, queued: 0, position: 0, order: [], draft: null, copy: null, replace: 0, incoming: null }
export const currentPattern = (s: State) => s.seed ? s.scratch : s.bank.slots[s.slot - 1] ?? s.scratch
const restored = lastMotion(score)
export const initial: State = {
  pass: 0, waiting: false, motionFrames: restored?.take.frames ?? 0, motionCount: restored?.take.moves.length ?? 0,
  playing: false, repeat: 0, revised: false, square: false, frame: 0, peak: 0,
  mode: 0, count: 0, length: 0, takeBar: 0, accent: !score.fitted, blind: false, exporting: false, notice: "",
  editing: false, editBar: 0, cursor: 0, step: 0, scratch: { source: 0, cells: score.bars[0].cells },
  ...emptySelection, ...readBank(factory(score.bars), score.bars.length),
  baseLatency: 0, underruns: null,
  values: score.bars[0].values, held: channels.map(() => null), loading: false, error: "",
}
export const barAt = (frame: number) => score.bars.findLastIndex(bar => bar.frame <= frame)
export const time = (frame: number) => {
  const seconds = Math.floor(frame / 48000)
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
}

type Command =
  | { type: "grid", bar: number, cells: readonly Cell[], slots: Bank["slots"], order: readonly number[] }
  | { type: "launch", order: readonly number[], cells?: readonly Cell[] }
  | { type: "cell", slot: number, index: number, cell: Cell }
  | { type: "record" | "replay" | "capture" | "startMotion" | "finishMotion" }
  | { type: "playMotion", take: Take }
  | { type: "load", take: unknown, start?: boolean }
  | { type: "comparison", accent: boolean }
  | { type: "play", on: boolean }
  | { type: "repeat", mode: State["repeat"] }
  | { type: "select", revised?: boolean, square: boolean }
  | { type: "cue", bar: number }
  | { type: "control", index: number, value: number }
  | { type: "read", seq: number }
type Snapshot = Pick<State, "waiting" | "slot" | "queued" | "position" | "step" | "frame" | "playing" | "peak" | "values" | "mode" | "count" | "length" | "takeBar"> &
  { seq: number, full: boolean, held: number[], revised: boolean }
type Response = Snapshot | { recorded: Take | null, full?: boolean } | { failedMotion: true } | { take: unknown } | { loaded: boolean, started: boolean }


// Browser resources belong to the shell. Only the worklet advances musical time.
export function controller(show: (state: State) => void) {
  let state = initial
  // Some engines expose baseLatency only. Never infer xruns from UI message gaps.
  let context: (AudioContext & { playbackStats?: { underrunEvents: number } }) | undefined
  let node: AudioWorkletNode | undefined
  let compiled: WebAssembly.Module | undefined
  let swapped = false
  let motion = restored
  let recording: Scene | undefined
  let pendingReplay: Motion | undefined
  let original: (Scene & Pick<State, "held" | "cursor">) | undefined
  let variation: { source: Pattern, scratch: Pattern, order: readonly number[] } | undefined
  let seed = 0
  let pending: Command | undefined
  let statusTimer: number | undefined
  let seq = 0
  let timer: number | undefined
  let awaiting = false
  const post = (message: Command) => node?.port.postMessage(message)
  const update = (changes: Partial<State>) => {
    state = { ...state, ...changes }
    show(state)
  }
  const notify = (notice: string) => {
    window.clearTimeout(statusTimer)
    update({ notice })
    statusTimer = window.setTimeout(() => update({ notice: "" }), 4500)
  }
  const select = () => post({type: "select", revised: state.revised !== swapped, square: state.square})
  const grid = () => post({ type: "grid", bar: state.editBar, cells: state.scratch.cells,
    slots: state.bank.slots, order: state.order })
  const poll = () => {
    if (awaiting || !node) return
    awaiting = true
    post({ type: "read", seq })
  }
  const receive = ({ data }: MessageEvent<Response>) => {
    if ("failedMotion" in data) {
      finishPass()
      return notify("Could not replay this motion. Your patterns are unchanged.")
    }
    if ("recorded" in data) {
      const scene = recording
      recording = undefined
      finishPass()
      if (!data.recorded || !scene) return notify("Recording cancelled. The previous take is intact.")
      saveMotion({ ...scene, format: "acid-pal/steps-take/1", take: data.recorded },
        data.full ? "Limit reached. First 32,768 moves saved." : "Take saved. Press Replay or export Motion A/B.")
      return
    }
    if ("take" in data) {
      const finish = (message: string) => { update({ exporting: false }); notify(message) }
      if (!compiled) return finish("Audio module unavailable.")
      try { exportPair(compiled, data.take, state.accent, state.square, score.fitted, finish) }
      catch { finish("The browser could not start the export worker.") }
      return
    }
    if ("loaded" in data) {
      if (data.started) update({ playing: true, mode: 2 })
      else notify(data.loaded ? "Take loaded. Press Replay to audition it." : "Invalid take or transport still moving.")
      refresh()
      return
    }
    awaiting = false
    if (data.seq !== seq) return
    const { frame, step, playing, peak, values, mode, count, length, takeBar } = data
    if (pendingReplay) {
      if (!playing && !peak) {
        const next = pendingReplay
        pendingReplay = undefined
        beginReplay(next)
      }
      return
    }
    if (state.pass === 2 && !playing && mode === 0) return finishPass()
    const held = data.held.map(v => v < 0 ? null : v)
    if (data.full && state.mode === 1) notify("Recording limit reached. The first 32,768 moves are saved.")
    const underruns = context?.playbackStats?.underrunEvents ?? null
    update({ frame, step, playing, peak, values, underruns, held, mode, count, length, takeBar, waiting: data.waiting,
      ...(state.editing ? { slot: data.slot, queued: data.queued, position: data.position } : {}),
      revised: data.revised !== swapped })
    if (!playing && peak === 0) {
      window.clearInterval(timer)
      timer = undefined
    }
  }
  const refresh = () => {
    if (node && timer === undefined) timer = window.setInterval(poll, 55)
  }
  const fail = (error: unknown) => {
    console.error(error)
    window.clearInterval(timer)
    timer = undefined
    awaiting = false
    node?.disconnect()
    node = undefined
    pending = undefined
    void context?.close()
    context = undefined
    if (state.pass) finishPass()
    update({ loading: false, playing: false, peak: 0, baseLatency: 0, underruns: null,
      error: "Audio unavailable. Open the downloaded file in current Chrome or serve it on localhost." })
  }
  const connect = async () => {
    update({ loading: true, error: "" })
    const audio = context = new AudioContext({ sampleRate: 48000, latencyHint: 512 / 48000 })
    const ready = await prepareAudio(audio, score.fitted)
    compiled = ready.module
    node = ready.node
    node.onprocessorerror = fail
    node.port.onmessage = receive
    if (state.editing) grid()
    else post({ type: "cue", bar: barAt(state.frame) })
    select()
    post({ type: "repeat", mode: state.repeat })
    state.held.forEach((value, index) => {
      if (value !== null) post({ type: "control", index, value })
    })
    post({ type: "comparison", accent: state.accent })
    post(pending ?? { type: "play", on: state.playing })
    pending = undefined
    node.connect(audio.destination)
    update({ loading: false, baseLatency: audio.baseLatency || 0 })
    refresh()
  }
  function hold(index: number, value: number | null) {
    const held = [...state.held]
    const { min, max } = channels[index]
    held[index] = value === null ? null : Math.min(max, Math.max(min, value))
    post({ type: "control", index, value: held[index] ?? -1 })
    update({ held })
  }
  function cue(index: number) {
    variation = undefined
    const bar = Math.min(score.bars.length - 1, Math.max(0, index))
    post({ type: "cue", bar })
    const { frame, values } = score.bars[bar]
    update({ frame, values, mode: 0, editing: false, ...emptySelection })
  }
  function edit(id: Extract<Action, { _tag: "Edit" }>["id"]) {
    if (!state.editing) return
    const pattern = currentPattern(state)
    const cells = [...pattern.cells]
    const i = state.cursor
    const old = cells[i]
    let cell: Cell = { ...old, kind: "note" }
    switch (id) {
      case "undo": cell = score.bars[pattern.source].cells[i]; break
      case "emphasis": cell = { ...cell, accent: !old.accent }; break
      case "slide": cell = { ...cell, slide: !old.slide }; break
      case "rest": cell = { ...cell, kind: old.kind === "rest" ? "note" : "rest" }; break
      case "tie":
        if (!i) return
        cell = { ...cell, kind: old.kind === "tie" ? "note" : "tie" }
        break
      case "shorter": case "longer":
        cell = { ...cell, gate: Math.max(1, Math.min(11, old.gate + (id === "longer" ? 1 : -1))) }
        break
      default:
        cell = { ...cell, pitch: Math.max(12, Math.min(96, old.pitch + { lower: -12, higher: 12, down: -1, up: 1 }[id])) }
    }
    cells[i] = cell
    post({ type: "cell", slot: state.slot, index: i, cell })
    const changed = { ...pattern, cells }
    if (state.slot === 0) update({ scratch: changed })
    else save(writeSlot(state.bank, state.slot, changed))
  }

  function save(bank: Bank) {
    const storage = state.storage === "local" ? persist(bank) : "session"
    if (storage !== state.storage) notify("Storage unavailable. Use Save Bank to keep your patterns.")
    update({ bank, storage })
  }
  function launch(order: readonly number[], copy?: Pattern) {
    post({ type: "launch", order, ...(copy ? { cells: copy.cells } : {}) })
    update({ order, draft: null, copy: null, replace: 0, notice: "",
      ...(state.playing && node ? { queued: order[0] } : { slot: order[0], queued: 0, position: 0, step: 0 }) })
  }
  function pad(slot: number) {
    if (!state.editing || state.incoming) return
    const target = state.bank.slots[slot - 1]
    if (state.draft) {
      if (!target) return notify("Save a pattern in this slot first.")
      if (state.draft.length >= maxBars) return notify("Chain full. Press Run or remove the last bar.")
      return update({ draft: [...state.draft, slot], notice: "" })
    }
    if (state.copy || !target) {
      if (target && state.replace !== slot) return update({ replace: slot })
      const copy = state.copy ?? currentPattern(state)
      save(writeSlot(state.bank, slot, copy))
      launch([slot], copy)
      notify("Pattern " + letter(slot) + " saved. Edits to named patterns save automatically.")
    } else launch([slot])
  }
  async function bounce(line: { score: unknown, bank: Bank, motion?: Motion }) {
    if (state.exporting) return
    if (state.playing) return notify("Pause to export a matched comparison.")
    if (state.blind) return notify("Reveal the voices before exporting named WAVs.")
    const { accent } = state
    const square = line.motion?.square ?? state.square
    const finish = (message: string) => { update({ exporting: false }); notify(message) }
    update({ exporting: true, notice: "" })
    try {
      const module = compiled ?? (await compileSynth()).module
      exportPair(module, undefined, accent, square, score.fitted, finish, line)
    } catch { finish("The browser could not start the export worker.") }
  }
  function memory(id: Extract<Action, { _tag: "Memory" }>["id"]) {
    if (!state.editing) return
    if (state.incoming) {
      if (id === "saveBank") return update({ incoming: null })
      if (id !== "openBank" || state.playing) return
      save(state.incoming)
      update({ ...emptySelection, step: 0 })
      grid()
      return notify("Bank loaded. Press Run to hear the saved chain.")
    }
    switch (id) {
      case "copy": return update({ draft: null, copy: state.copy ? null : currentPattern(state), replace: 0, notice: "" })
      case "chain": return update({ draft: state.draft ? null : [], copy: null, replace: 0, notice: "" })
      case "back": return update({ draft: state.draft?.slice(0, -1) ?? null })
      case "run": {
        const chain = state.draft ?? state.bank.chain
        if (chain.length < 2) return notify("Choose at least two patterns. Repeats are welcome.")
        if (state.draft) save({ ...state.bank, chain })
        launch(chain)
        if (!state.playing) send(Action.Key({ id: "play" }))
        return
      }
      case "saveBank":
        downloadJson("Pressure.bank.json", state.bank)
        return notify("Bank saved with the eight slots and chain. Scratch is temporary.")
      case "openBank": {
        if (state.playing) return notify("Pause to open a bank.")
        const invalid = () => notify("Invalid Pressure bank. Your patterns are unchanged.")
        chooseJson(input => {
          if (!state.editing || state.playing || state.pass || variation) return notify("Pause in Steps to open a bank.")
          const incoming = parseBank(input, score.bars.length)
          if (!incoming) return invalid()
          update({ incoming, copy: null, replace: 0, draft: null, notice: "" })
        }, invalid, 65536)
        return
      }
      case "line":
      case "bounce": {
        const patterns = state.order.length ? state.order.map(n => state.bank.slots[n - 1]!) : [state.scratch]
        const panel = score.bars[state.editBar].values.map((v, i) => state.held[i] ?? v)
        const line = nativeLine(patterns, panel, state.square, score)
        if (id === "line") {
          downloadJson("Pressure.line.json", line)
          return notify("Score saved with the current patch and " + patterns.length + " bar(s).")
        }
        void bounce({ score: line, bank: state.bank })
      }
    }
  }
  // Keep the large array of gestures out of the reactive view and its
  // 55 ms metering path. Scenes use immutable references to the saved cells.
  const scene = (): Scene => ({ bank: state.bank, order: state.order, scratch: state.scratch, square: state.square })
  function saveMotion(document: Motion, message: string) {
    motion = document
    update({ motionCount: document.take.moves.length, motionFrames: document.take.frames })
    notify(storeMotion(document) ? message : "Take kept in memory. Save it to disk before closing.")
  }
  function startAudio(command: Command) {
    if (node) {
      void context?.resume().catch(fail)
      post(command)
    } else {
      pending = command
      if (!state.loading) void connect().catch(fail)
    }
    refresh()
  }
  function beginReplay(document: Motion) {
    const { bank, order, scratch, square, take } = document
    original = { ...scene(), held: state.held, cursor: state.cursor }
    const editBar = scratch.source
    seq++
    update({ bank, order, scratch, square, editBar, pass: 2, mode: 2, playing: true,
      cursor: 0, position: 0, queued: 0, slot: order[0] ?? 0, frame: 0, waiting: false,
      count: take.moves.length, values: score.bars[editBar].values, notice: "" })
    grid()
    select()
    startAudio({ type: "playMotion", take })
  }
  function finishPass() {
    seq++
    pendingReplay = undefined
    recording = undefined
    pending = undefined
    const restore = original
    original = undefined
    const { scratch, order } = restore ?? state
    const editBar = scratch.source
    const { frame, values } = score.bars[editBar]
    update({ ...restore, frame, values, editBar, position: 0, queued: 0, slot: order[0] ?? 0,
      pass: 0, step: 0, mode: 0, playing: false, peak: 0, waiting: false })
    grid()
    if (restore) {
      select()
      restore.held.forEach((v, index) => post({ type: "control", index, value: v ?? -1 }))
    }
    refresh()
  }
  function review(document: Motion) {
    if (!node) return beginReplay(document)
    // Wait for the previous transport's short fade before replacing its grid.
    // Once started, all note and gesture timing belongs to Rust.
    pendingReplay = document
    post({ type: "play", on: false })
    update({ playing: false, pass: 2, waiting: true, notice: "" })
    refresh()
  }
  function performance(id: Extract<Action, { _tag: "Motion" }>["id"]) {
    if (!state.editing || state.incoming || state.loading || state.copy || state.draft) return
    if (state.pass) {
      if (state.pass === 1 && id === "motionRec") post({ type: "finishMotion" })
      return
    }
    if (variation && !["vary", "revert", "keep"].includes(id)) return
    switch (id) {
      case "motionRec":
        recording = scene()
        update({ pass: 1, waiting: state.playing, playing: true, mode: 1, count: 0, notice: "" })
        return startAudio({ type: "startMotion" })
      case "motionReplay": if (motion) review(motion); return
      case "motionDemo": return review(demoMotion(score))
      case "motionZip": if (motion) void bounce(motionLine(motion, score)); return
      case "motionSave":
        if (motion) downloadJson("Pressure.motion.json", motion)
        return
      case "motionOpen": {
        if (state.playing) return
        const invalid = () => notify("Invalid Steps motion. Your last take is unchanged.")
        chooseJson(input => {
          if (!state.editing || state.playing || state.pass || variation) return
          const document = parseMotion(input, score)
          if (!document) return invalid()
          saveMotion(document, "Steps motion loaded. Replay leaves your bank intact.")
        }, invalid)
        return
      }
      case "vary": {
        const source = variation?.source ?? currentPattern(state)
        if (!source.cells.some(c => c.kind === "note")) return notify("Add a note before making a variation.")
        variation ??= { source, scratch: state.scratch, order: state.order }
        const scratch = vary(source, ++seed)
        const changed = scratch.cells.flatMap((cell, i) => cell === source.cells[i] ? [] : [i])
        post({ type: "launch", order: [], cells: scratch.cells })
        update({ scratch, order: [], seed, changed, notice: "", queued: 0,
          ...(state.playing && node ? {} : { slot: 0, position: 0 }) })
        return
      }
      case "revert": {
        if (!variation) return
        const { scratch, order } = variation
        variation = undefined
        update({ seed: 0, changed: [], scratch, notice: "" })
        if (order.length) launch(order)
        else {
          post({ type: "launch", order: [], cells: scratch.cells })
          update({ order, slot: 0, queued: 0, position: 0 })
        }
        return
      }
      case "keep": {
        if (!variation) return
        const slot = state.bank.slots.indexOf(null) + 1
        const pattern = state.scratch
        const prior = variation.scratch
        variation = undefined
        update({ seed: 0, changed: [], scratch: slot ? prior : { ...pattern, source: state.editBar } })
        if (!slot) {
          update({ copy: pattern })
          return notify("Bank full. Choose a destination twice to replace it, or cancel to keep this scratch bar.")
        }
        save(writeSlot(state.bank, slot, pattern))
        launch([slot], pattern)
        return notify("Variation saved to " + letter(slot) + ". The source is unchanged.")
      }
    }
  }

  function send(action: Action) {
    seq++
    refresh()
    if (state.pass) {
      if (action._tag === "Key" && action.id === "play" && state.pass === 2 && state.waiting) return
      if (action._tag === "Key" && (action.id === "stop" ||
          state.pass === 1 && ["play", "record"].includes(action.id))) {
        if (state.pass === 1 && node) post({ type: "finishMotion" })
        else {
          post({ type: "play", on: false })
          finishPass()
        }
        return
      }
      if (["Pad", "Memory", "Edit", "Cue"].includes(action._tag) ||
          action._tag === "Key" && ["edit", "replay", "record"].includes(action.id)) return
    }
    if (variation && ["Pad", "Memory", "Edit"].includes(action._tag)) return
    if (state.incoming && action._tag !== "Memory" && action._tag !== "Cue" &&
      !(action._tag === "Key" && action.id === "edit")) return
    switch (action._tag) {
      case "Motion": return performance(action.id)
      case "Memory": return memory(action.id)
      case "Pad": return pad(action.slot)
      case "Step": return update({ cursor: action.index })
      case "Edit": return edit(action.id)
      case "Cue": return cue(action.bar)
      case "Turn": return hold(action.index, action.value)
      case "Hold":
        return hold(action.index, state.held[action.index] === null ? state.values[action.index] : null)
      case "Key": break
    }
    if (state.editing && action.id === "record") return performance("motionRec")
    if (state.editing && action.id === "replay") return performance("motionReplay")
    if (state.editing && ["load", "export", "pair", "repeat", "alternate"].includes(action.id)) return
    switch (action.id) {
      case "edit": {
        if (state.editing) return cue(state.editBar)
        if (state.mode === 1) return
        const editBar = barAt(state.frame)
        const { cells, values, frame } = score.bars[editBar]
        update({ editing: true, mode: 0, editBar, cursor: 0, scratch: { source: editBar, cells },
          values, frame, step: 0, notice: "", ...emptySelection })
        grid()
        break
      }
      case "record":
        if (state.mode === 1) {
          post({type: "play", on: false})
          update({ playing: false, mode: 0 })
        } else {
          update({playing: true, mode: 1, count: 0, length: 0})
          if (node) {
            void context?.resume().catch(fail)
            post({type: "record"})
          } else {
            pending = {type: "record"}
            if (!state.loading) void connect().catch(fail)
          }
        }
        break
      case "replay":
        if (state.mode === 1 || state.loading) return
        if (!state.length) {
          if (state.playing) return notify("Pause to load the 24-bar demo.")
          const demo: Command = { type: "load", take: __DEMO__, start: true }
          if (node) {
            void context?.resume().catch(fail)
            post(demo)
          } else {
            pending = demo
            void connect().catch(fail)
          }
        } else {
          void context?.resume().catch(fail)
          post({type: "replay"})
          update({playing: true, mode: 2})
        }
        break
      case "export":
        if (state.exporting || !state.length || state.mode === 1) return
        if (state.playing) return notify("Pause to export the saved take.")
        if (state.blind) return notify("Reveal the comparison before exporting named WAVs.")
        update({exporting: true})
        post({type: "capture"})
        break
      case "load":
        if (state.playing || state.editing) return notify("Stop playback and leave Steps before loading a take.")
        // Unlock during the click, before an asynchronous file dialog can
        // consume the browser's user activation.
        if (!node && !state.loading) void connect().catch(fail)
        chooseJson(take => {
          if (state.playing || state.editing) return notify("Stop playback and leave Steps before loading a take.")
          if (node) {
            post({type: "load", take})
            refresh()
          } else {
            pending = {type: "load", take}
            if (!state.loading) void connect().catch(fail)
          }
        }, () => notify("Choose a Pressure.take.json file from an exported ZIP."))
        break
      case "filter":
      case "accent":
        if (score.fitted || state.blind) return
        update({ accent: action.id === "accent" })
        post({type: "comparison", accent: state.accent})
        break
      case "blind":
        if (!state.blind) {
          swapped = Math.random() < .5
          update({blind: true, revised: false})
          select()
          notify("X and Y are shuffled. Switch with A and B, then reveal.")
        } else {
          const names = score.fitted ? ["Direct", "Fitted"] : state.accent ? ["Direct", "Sweep"] : ["Original", "Revised"]
          notify("X was " + names[Number(swapped)] + " · Y was " + names[Number(!swapped)])
          update({blind: false, revised: state.revised !== swapped})
          swapped = false
        }
        break
      case "store":
        notify(savePatch(state.values.map((v, i) => state.held[i] ?? v)))
        break
      case "recall": {
        const patch = readPatch()
        if (!patch) return notify("Store a patch to recall it here.")
        patch.forEach((v, i) => hold(i, v))
        notify("Patch recalled. Auto All restores the score.")
        break
      }
      case "play":
        pending = undefined
        update({ playing: !state.playing })
        if (!node && !state.loading) void connect().catch(fail)
        else {
          if (state.playing && context?.state !== "running") void context?.resume().catch(fail)
          post({ type: "play", on: state.playing })
        }
        break
      case "stop":
        pending = undefined
        post({ type: "play", on: false })
        update({ playing: false, peak: 0 })
        if (state.editing) {
          update({ slot: state.order[0] ?? 0, queued: 0, step: 0, position: 0 })
          grid()
        } else cue(0)
        break
      case "alternate":
      case "repeat":
      case "pair": {
        if (action.id === "alternate" && !score.fitted) return
        const repeat = action.id === "alternate" ? (state.repeat === 3 ? 2 : 3)
          : action.id === "pair" ? (state.repeat >= 2 ? 0 : 2)
          : state.repeat === 1 ? 0 : 1
        update({ repeat })
        post({ type: "repeat", mode: state.repeat })
        break
      }
      case "reset":
        state.held.forEach((value, index) => {
          if (value !== null) post({ type: "control", index, value: -1 })
        })
        update({ held: initial.held })
        break
      default:
        if (action.id === "A" || action.id === "B") {
          update({ revised: action.id === "B" })
          select()
        } else {
          update({ square: action.id === "square" })
          // A loop may have switched voices since the last meter read.
          post({ type: "select", square: state.square })
        }
    }
  }
  const shortcuts = { a: "A", b: "B", x: "alternate", "1": "saw", "2": "square", " ": "play", r: "reset", t: "record", p: "replay" } as const
  window.addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
    const key = e.key.toLowerCase()
    if (e.target instanceof Element && e.target.closest(".timeline") && ["arrowleft", "arrowright"].includes(key)) {
      e.preventDefault()
      e.stopPropagation()
      send(Action.Cue({ bar: barAt(state.frame) + (key === "arrowright" ? 1 : -1) }))
    } else if (state.editing && key === "v") {
      e.preventDefault()
      if (!e.repeat) send(Action.Motion({ id: "vary" }))
    } else if (Object.hasOwn(shortcuts, key)) {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) send(Action.Key({ id: shortcuts[key as keyof typeof shortcuts] }))
    }
  }, true)
  return send
}
