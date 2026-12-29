// The session and both renderers share this protocol. File paths and the
// audio clock stay in Rust. Never convert a score revision to a JS number.
import { StepRow } from '@opsydyn/effect-knobs'
import {
  button,
  isStepKey,
  stepButtons,
  stepState,
  stepValue,
  transport,
  voiceChange,
  type Gesture,
  type Step,
  type Wave,
} from './instrument.ts'

type Mode = 'live' | 'record' | 'replay'
export type Controls = { epoch: number; version: number; held: readonly (number | null)[] }
export type Reply = {
  serial: number
  period: 256 | 512
  dirty: boolean
  host_clock: boolean
  controls: Controls
  phase: 'ready' | 'playing' | 'stopping' | 'stopped' | 'complete' | 'fault'
  mode: Mode
  notice: string
  unsaved: boolean
  exporting: boolean
  take: { rate: number; frames: number; wave: Wave; moves: number } | null
  name: string
  loaded: boolean
  error: string | null
  revision: string
  locked: boolean
  wave: Wave
  swing: number
  bpm: number
  bars: number
  device: string
  rate: number
  requested: number
  frames: number
  xruns: number
  rt_denied: boolean
  position: { bar: number; step: number; pattern: number; notes: Step[] }
  meter: {
    frame: number
    peak: number
    values: number[]
    callbacks: number
    min_frames: number
    max_frames: number
    over_budget: number
    long_gaps: number
    max_gap_us: number
    moves: number
    overflow: boolean
  }
}
export type Command =
  | { kind: 'poll' | 'stop' | 'open' | 'demo' | 'save' | 'wav' | 'save_score' }
  | { kind: 'discard'; confirmed: true }
  | { kind: 'play'; mode: Mode }
  | { kind: 'oscillator'; wave: Wave }
  | { kind: 'period'; frames: 256 | 512 }
  | { kind: 'edit'; epoch: number; index: number; value: number | null }
  | { kind: 'reset'; epoch: number }
  | { kind: 'bar'; bar: number }
  | { kind: 'write_step'; epoch: number; revision: string; bar: number; step: number; value: Step }
  | { kind: 'undo'; epoch: number; revision: string }

export function dialCommand(epoch: number, gesture: Gesture, current: number, held: boolean) {
  const change = voiceChange(gesture, current, held)
  return change && { kind: 'edit' as const, epoch, ...change }
}

export const two = (x: number) => String(x).padStart(2, '0')
function pad(step: Step, i: number, selected: number, playing: number, fixed: boolean) {
  const n = typeof step === 'string' ? undefined : step.note
  const text = n
    ? ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][n.pitch % 12] +
      (Math.floor(n.pitch / 12) - 1)
    : step === 'tie'
      ? 'TIE'
      : '–'
  const detail = n
    ? text + '   GATE ' + n.gate + '/12' + (n.accent ? '   ACC' : '') + (n.slide ? '   SLIDE' : '')
    : step === 'tie'
      ? 'TIE'
      : 'REST'
  return {
    id: 'step' + i,
    text,
    label: 'Step ' + (i + 1) + ', ' + detail,
    detail,
    ...button(fixed, step !== 'rest'),
    number: two(i + 1),
    selected: i === selected,
    playing: i === playing,
    accent: n?.accent ?? false,
    slide: n?.slide ?? false,
    gate: n?.gate ?? 0,
  }
}

// Cursor is view-local. A delayed poll must never change selection, guards,
// take state or the revision that a subsequent key press will target.
export type Session = { readonly reply: Reply; readonly cursor: number }
export function receive(reply: Reply, last?: Session): Session {
  if (last && last.reply.serial >= reply.serial) return last
  const reset =
    !last ||
    reply.loaded ||
    last.reply.position.bar !== reply.position.bar ||
    last.reply.controls.epoch !== reply.controls.epoch
  return { reply, cursor: reset ? 0 : last.cursor }
}
export function panel({ reply: r, cursor }: Session, pending = false) {
  const { bar, step, notes } = r.position
  const mode =
    r.phase === 'stopping' ? 'stopping' : r.phase === 'playing' ? (r.mode === 'live' ? 'play' : r.mode) : ''
  const t = transport(
    {
      mode,
      loading: pending,
      reviewing: false,
      exporting: r.exporting,
      locked: r.locked,
      take: !!r.take,
      unsaved: r.unsaved,
    },
    'session',
  )
  const { active, fixed, blocked } = t
  const playing = active ? step - 1 : -1
  const selected = active ? playing : cursor
  const current = stepState(notes, selected + 1)
  const recording = active && r.mode === 'record'
  const replaying = active && r.mode === 'replay'
  const wave = replaying ? r.take?.wave : r.wave
  const keys = {
    play: t.play,
    stop: t.stop,
    reset: button(pending),
    saw: button(fixed, wave === 'saw'),
    square: button(fixed, wave === 'square'),
    large: button(fixed, r.period === 512),
    small: button(fixed, r.period === 256),
    open: button(fixed || r.unsaved || r.dirty),
    demo: button(fixed || r.unsaved || r.dirty),
    score: button(fixed, r.dirty),
    previous: button(fixed || bar <= 1),
    next: button(fixed || bar >= r.bars),
    ...stepButtons(current, blocked),
    undo: button(blocked || !r.dirty),
    record: t.record,
    replay: t.replay,
    save: t.save,
    wav: button(fixed || !r.take, r.exporting),
    discard: t.discard,
  }
  const pads = notes.map((s, i) => pad(s, i, selected, playing, fixed))
  const m = r.meter
  const mismatch = m.callbacks > 0 && (m.min_frames !== r.requested || m.max_frames !== r.requested)
  const timing = !!(r.xruns || r.rt_denied || m.over_budget || m.long_gaps || mismatch)
  const fault = !!(r.error || m.overflow)
  const takeLabel = r.exporting
    ? 'EXPORTING'
    : recording
      ? 'RECORDING'
      : replaying
        ? 'REPLAY'
        : r.unsaved
          ? 'UNSAVED TAKE'
          : r.take
            ? 'TAKE'
            : 'NO TAKE'
  const takeInfo = recording
    ? m.moves + ' moves'
    : r.take
      ? (r.take.frames / r.take.rate).toFixed(2) + ' s   /   ' + r.take.moves + ' moves   /   ' + r.take.wave
      : 'Record the five knobs'
  const status = r.exporting
    ? 'EXPORTING'
    : r.phase === 'stopping'
      ? 'STOPPING'
      : recording
        ? 'RECORD'
        : replaying
          ? 'REPLAY'
          : r.phase.toUpperCase()
  function message() {
    if (r.error) return r.error
    if (m.overflow) return 'Recording full. Previous take kept.'
    if (r.exporting) return 'Rendering WAV. Stop cancels export.'
    if (r.notice) return r.notice
    if (r.rt_denied) return 'Real-time priority denied. Check the audio output.'
    if (mismatch) return 'The device delivered a different buffer size than requested.'
    if (timing) return 'Audio timing warning. Check the device or try a larger buffer.'
    if (r.phase === 'stopping') return 'Stopping…'
    if (replaying) return 'Turn a knob to override the take. HOLD returns to its recorded motion.'
    if (recording) return 'Recording from bar one. Press Stop to keep a shorter take.'
    if (active) return 'Turn a knob to override the score. Press HOLD to hand it back.'
    if (r.unsaved) return 'Save or clear the take before editing.'
    if (r.locked) return 'Score locked.'
    if (r.take) return 'Play runs the score. Replay includes the recorded moves. Clear the take to edit.'
    if (r.dirty) return 'Changes apply to every repeat. Save Score or Undo.'
    if (r.phase === 'complete') return 'Performance complete. Play restarts at bar one.'
    return 'Select a step to edit its note. Changes apply to every repeat.'
  }
  return {
    session: { reply: r, cursor },
    keys,
    pads,
    selected,
    active,
    recording,
    replaying,
    status,
    timing,
    fault,
    takeLabel,
    takeInfo,
    message: message(),
    peak: active ? m.peak : 0,
    seconds: Math.floor(m.frame / r.rate),
    isNote: current.note,
  }
}
export type Panel = ReturnType<typeof panel>
export type KeyId = keyof Panel['keys']
type Result = { command?: Command; selection?: Session; confirm?: true }

// Route a key only against the state that produced its availability. The
// native confirm sheet and the web two-press prompt supply the same decision.
export function press(view: Panel, id: string, confirmed = false): Result {
  const { reply: r, cursor } = view.session
  const { bar, notes } = r.position
  const index = view.pads.findIndex((p) => p.id === id)
  if (index >= 0) {
    if (view.pads[index].disabled) return {}
    const row = { label: 'Bass sequence', steps: view.pads.map((p) => p.on), playing: -1 }
    const next = StepRow.update({ cursor }, { _tag: 'Pressed', index }, row)
    return { selection: { reply: r, cursor: next.model.cursor } }
  }
  if (!Object.hasOwn(view.keys, id) || view.keys[id as KeyId].disabled) return {}
  const epoch = r.controls.epoch
  const revision = r.revision
  if (isStepKey(id)) {
    const value = stepValue(notes, cursor + 1, id, false)
    return value ? { command: { kind: 'write_step', epoch, revision, bar, step: cursor + 1, value } } : {}
  }
  switch (id) {
    case 'play':
    case 'record':
    case 'replay':
      return { command: { kind: 'play', mode: id === 'play' ? 'live' : id } }
    case 'stop':
    case 'open':
    case 'demo':
    case 'save':
    case 'wav':
      return { command: { kind: id } }
    case 'saw':
    case 'square':
      return { command: { kind: 'oscillator', wave: id } }
    case 'small':
    case 'large':
      return { command: { kind: 'period', frames: id === 'small' ? 256 : 512 } }
    case 'reset':
      return { command: { kind: 'reset', epoch } }
    case 'score':
      return { command: { kind: 'save_score' } }
    case 'previous':
    case 'next':
      return { command: { kind: 'bar', bar: bar + (id === 'next' ? 1 : -1) } }
    case 'undo':
      return { command: { kind: 'undo', epoch, revision } }
    case 'discard':
      return confirmed ? { command: { kind: 'discard', confirmed: true } } : { confirm: true }
    default:
      return {}
  }
}
