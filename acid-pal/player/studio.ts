// The native session owns the clock, the score and the device. No Web Audio.
import { BrowserHost, Html } from 'effect/ui/html'
import { UiSchema } from 'effect/ui'
import { Effect, Schema } from 'effect'
import { Lcd, Meter, Panel, Screw, screwTurns, type IconName } from '@opsydyn/effect-knobs'
import { Brand } from './brand.ts'
import { voiceControls } from './voice-controls.ts'
import { rolls } from './variation-roll.ts'
import { dialCommand, panel, press, receive, two,
  type Command, type Controls, type KeyId, type Panel as View, type Reply } from './studio-session.ts'

const green = '#c1f959'
const Action = UiSchema.TaggedEnum({
  Key: { id: Schema.String },
  Turn: { index: Schema.Number, value: Schema.Number, epoch: Schema.Number },
  Hold: { index: Schema.Number, epoch: Schema.Number },
})
type Action = typeof Action.Type
const State = Schema.Struct({
  title: Schema.String, detail: Schema.String, status: Schema.String, message: Schema.String,
  revision: Schema.String, epoch: Schema.Number,
  active: Schema.Boolean, busy: Schema.Boolean, isNote: Schema.Boolean,
  keys: Schema.Record(Schema.String, Schema.Struct({disabled:Schema.Boolean, on:Schema.Boolean})),
  pads: Schema.Array(Schema.Struct({
    id: Schema.String, label: Schema.String, number: Schema.String, gate: Schema.Number,
    disabled: Schema.Boolean, selected: Schema.Boolean, playing: Schema.Boolean, on: Schema.Boolean,
  })),
  selected: Schema.Number,
  time: Schema.String, bpm: Schema.Number, bar: Schema.Number, step: Schema.Number, pattern: Schema.Number,
  peak: Schema.Number, chart: Schema.String, labels: Schema.Array(Schema.String),
  values: Schema.Array(Schema.Number), held: Schema.Array(Schema.NullOr(Schema.Number)),
  device: Schema.String, rate: Schema.String, period: Schema.String, xruns: Schema.String,
  late: Schema.String, gap: Schema.String, warning: Schema.Boolean,
  unsaved: Schema.Boolean, confirming: Schema.Boolean, exporting: Schema.Boolean,
  recording: Schema.Boolean, takeLabel: Schema.String, takeInfo: Schema.String,
})
type State = typeof State.Type

const Studio = Html.component({
  name: 'NativeStudio', props: State, model: Schema.Null, message: Action, events: Action,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: h => {
    const m = h.props
    const div = (cls: string) => h.div.attr('class', cls)
    const label = (name: string) => h.span.attr('class', 'label').children(name)
    const { button, knobs } = voiceControls<Action>(h, m,
      (index, value) => Action.Turn({ index, value, epoch: m.epoch }), index => Action.Hold({ index, epoch: m.epoch }))
    const key = (id: KeyId, text: string, icon?: IconName, hint = text, ring = green) => {
      const flags = m.keys[id]
      return button(id, text, Action.Key({ id }), flags.on || (id === 'discard' && m.confirming),
        flags.disabled, icon, hint, ring)
    }
    const stat = (name: string, value: string) =>
      div('stat').key(name).children(label(name), h.span.attr('title', value).children(value))
    return div('instrument studio sessionStudio').children(
      Panel(h, { label: 'ACID PAL Performance', finish: 'Brushed', colourway: 'Graphite' }).attr('id', 'plate').children(
        screwTurns('Pressure', 4).map((turn, i) => div('fixing bolt' + i).key('s' + i).children(Screw(h, { kind: 'Hex', turn }))),
        div('head').children(
          Brand(h, 'PERFORMANCE'),
          div('screen').children(Lcd(h, { label: 'Performance position', ink: green, fit: 250, readouts: [
            { caption: 'TIME', value: m.time, digits: 5 },
            { caption: 'BAR', value: two(m.bar), digits: 3 },
            { caption: 'BPM', value: String(m.bpm), digits: 3 },
          ] })),
          div('output').children(
            div('row').children(label('Output'), h.span.attr('class', 'db').children(
              (m.peak > 0.0001 ? (20 * Math.log10(m.peak)).toFixed(1) : '−∞') + ' dBFS')),
            div('meter').children(Meter(h, { label: 'Output peak', level: m.peak, orientation: 'Horizontal', segments: 26 })),
            div('row small').children(h.span.children(m.rate), h.span.children('MONO'), h.span.children(m.status)))),
        div('source').children(
          div('track').children(h.strong.attr('title', m.title).children(m.title), h.span.children(m.detail)),
          key('demo', 'EVOLUTION', undefined, 'Load Pressure Evolution'),
          key('open', 'OPEN FILE', undefined, 'Open a score or take JSON'),
          key('score', 'SAVE SCORE', undefined, 'Save score as new JSON', '#ffac52')),
        div('pattern').children(
          div('pat').children(label('Pattern'), h.strong.children(two(m.pattern))),
          div('scoreRoll').children(
            h.img.attrs({ src: m.chart, alt: 'Current phrase with accents and slides', draggable: 'false' }),
            m.pads.map((pad, i) => div('cell' + (pad.playing ? ' playing' : pad.selected ? ' selected' : '')).key(pad.id)
              .children(h.span.children(pad.number),
                button(pad.id, m.labels[i], Action.Key({id:pad.id}), pad.on, pad.disabled, undefined, pad.label)))),
          div('stepDetail').children(label('STEP ' + two(m.selected + 1)),
            h.strong.children(m.isNote ? m.pads[m.selected].gate + '/12' : m.labels[m.selected])),
          div('stepKeys').children(
            key('previous', 'BAR −', undefined, 'Previous bar'), key('next','BAR +',undefined,'Next bar'),
            key('lower', 'PITCH −'), key('raise', 'PITCH +'), key('shorter', 'GATE −'), key('longer', 'GATE +'),
            key('accent', 'ACC', undefined, 'Step accent'), key('slide', 'SLIDE'), key('tie', 'TIE'),
            key('rest', m.isNote ? 'REST' : 'NOTE'), key('undo', 'UNDO'))),
        div('bank').children(knobs),
        div('bottom studioTools').children(
          div('group').children(label('Transport'), div('keys').children(
            key('play', 'PLAY', 'play', 'Play the score'), key('stop', 'STOP', 'stop'),
            key('reset', 'RESET', undefined, 'Return all knobs to automation'))),
          div('group').children(label('Oscillator'), div('keys').children(key('saw', 'SAW'), key('square', 'SQUARE'))),
          div('group').children(label('Request frames'), div('keys').children(key('large','512'), key('small','256')))),
        div('takes').children(
          div('takeInfo' + (m.recording || m.unsaved ? ' hot' : '')).children(
            h.strong.children(m.takeLabel), h.span.children(m.takeInfo)),
          key('record', 'RECORD', 'record', 'Record a new take from bar one', '#ff7356'),
          key('replay', 'REPLAY', 'return', 'Replay the recorded performance'),
          key('save', 'SAVE TAKE', undefined, 'Save the score and knob moves as JSON', '#ffac52'),
          key('wav', 'WAV', 'waveform', 'Export the recorded take as 24-bit WAV'),
          key('discard', m.confirming ? 'SURE?' : 'CLEAR', undefined, 'Clear the take from memory', '#ff7356')),
        div(m.warning ? 'health warning' : 'health').children(
          stat('Output device', m.device), stat('Actual frames', m.period), stat('Xruns', m.xruns),
          stat('Over budget', m.late), stat('Max gap', m.gap)),
        div('hint').children(h.span.attr('role', 'status').children(m.message),
          h.span.attr('class', 'trim').children('⌘K Performance Panel   P Play   R Record   T Replay   ESC Stop'))))
  },
})

type MacWindow = Window & {
  webkit?: { messageHandlers: { acid: { postMessage: (message: string) => Promise<string> } } }
}

async function request(command: Command): Promise<Reply> {
  const bridge = (window as MacWindow).webkit?.messageHandlers.acid
  if (!bridge) throw Error('Open ACID PAL.app to use the native audio engine.')
  return JSON.parse(await bridge.postMessage(JSON.stringify(command)))
}

function present(view: View, last?: State): State {
  const { session: { reply: r }, seconds, keys, pads, selected, isNote, active, status, recording,
    takeLabel, takeInfo, peak, message } = view
  const audio = r.meter
  const { step, bar, pattern, notes } = r.position
  const graphic = !last || last.epoch !== r.controls.epoch || last.revision !== r.revision || last.pattern !== pattern
    ? rolls({ patterns: [{ steps: notes }] }, undefined, 1) : null
  const actual = audio.min_frames === audio.max_frames ? String(audio.max_frames)
    : audio.min_frames + '–' + audio.max_frames
  return {
    keys, pads, selected, isNote, revision: r.revision, epoch: r.controls.epoch,
    title: r.name, detail: r.bars + ' BARS   /   ' + r.swing + '% SWING   /   R' + r.revision.padStart(2, '0') + (r.locked ? '   LOCKED' : ''),
    active, status, bar, bpm: r.bpm, step, pattern, warning: view.timing || view.fault, busy: false,
    unsaved: r.unsaved, confirming: false, exporting: r.exporting, recording, takeLabel, takeInfo,
    time: Math.floor(seconds / 60) + ':' + two(seconds % 60), values: audio.values, peak,
    held: r.controls.held, message,
    labels: graphic?.labels[0] ?? last!.labels, chart: graphic?.chart[0] ?? last!.chart,
    device: r.device || 'System default', rate: r.requested ? r.rate / 1000 + ' kHz' : 'AUTO RATE',
    period: audio.callbacks ? actual : '—', xruns: audio.callbacks ? String(r.xruns) : '—',
    late: audio.callbacks ? String(audio.over_budget) : '—',
    gap: audio.callbacks > 1 ? (audio.max_gap_us / 1000).toFixed(2) + ' ms' : '—',
  }
}

function controller(first: State, initial: View, show: (state: State) => void) {
  let state = first
  let view = initial
  let controls = initial.session.reply.controls
  let polling = false
  let frame = 0
  let issued = 0
  let applied = 0
  let operation = 0
  let confirmTimer = 0
  const update = (patch: Partial<State>) => { state = { ...state, ...patch }; show(state) }
  const busy = (pending: boolean) => {
    view = panel(view.session, pending)
    update({ keys:view.keys, pads:view.pads, busy:pending, confirming:false })
  }
  // Keep unsent turns visible across meter polls. A native edit may reach
  // the window before an older request's reply, even while stopped.
  const pending = new Map<number, { value: number | null, id: number }>()
  function reconcile(incoming: Controls, ack = 0) {
    if (incoming.version > controls.version) {
      if (incoming.epoch !== controls.epoch) pending.clear()
      controls = incoming
    }
    const held = [...controls.held]
    for (const [index, edit] of pending) {
      if (edit.id && edit.id <= ack) pending.delete(index)
      else held[index] = edit.value
    }
    return held
  }
  window.addEventListener('acid-controls', event => {
    update({ held: reconcile((event as CustomEvent<Controls>).detail) })
  })
  function flush() {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    for (const [index, edit] of pending) {
      if (edit.id) continue
      edit.id = issued + 1
      void send({ kind: 'edit', epoch: controls.epoch, index, value: edit.value })
    }
  }
  // A gesture can finish just before Record is pressed in the native panel.
  // Flush its last value before the window loses the display clock.
  window.addEventListener('blur', flush)
  window.addEventListener('pointerup', flush)
  window.addEventListener('keyup', flush)
  // A timer update or a native button can overtake a web command reply.
  // Acknowledge pending turns independently from the transport snapshot.
  function accept(reply: Reply, ack = 0) {
    const held = reconcile(reply.controls, ack)
    const next = receive(reply, view.session)
    if (next === view.session) { update({ held }); return }
    const waiting = state.busy && ack < operation
    view = panel(next, waiting)
    update({ ...present(view, state), held, busy: waiting })
  }
  window.addEventListener('acid-studio', event => accept((event as CustomEvent<Reply>).detail))

  async function send(command: Command) {
    const id = ++issued
    if (!['poll', 'stop', 'edit', 'reset'].includes(command.kind)) {
      operation = id
      busy(true)
    }
    try {
      const reply = await request(command)
      // A turn flushed immediately before Play may still be in flight. Its
      // stopped snapshot must not end a new replay or clear the busy flag.
      if (id <= applied || id < operation) return
      applied = id
      accept(reply, id)
      if (state.busy && id >= operation) busy(false)
    } catch {
      if (id > applied && id >= operation) {
        applied = id
        busy(false)
        update({ held: reconcile(controls, id), warning: true, message: 'Studio connection lost. Quit ACID PAL and reopen it.' })
      }
    }
  }
  function activate(id: string) {
    const result = press(view, id, state.confirming)
    if (state.confirming) {
      clearTimeout(confirmTimer)
      update({ confirming:false })
    }
    if (result.selection) {
      view = panel(result.selection)
      update({keys:view.keys,pads:view.pads,selected:view.selected,isNote:view.isNote})
      return
    }
    if (result.confirm) {
      clearTimeout(confirmTimer)
      update({ confirming:true })
      confirmTimer = window.setTimeout(() => update({ confirming:false }), 3500)
      return
    }
    const command = result.command
    if (!command) return
    // A control notification can arrive before its full snapshot. Never
    // apply a gesture or score command to a different replay or score.
    if ('epoch' in command && command.epoch !== controls.epoch) return
    if (command.kind === 'reset') {
      controls.held.forEach((_, i) => pending.set(i, { value:null, id:issued+1 }))
      update({ held:reconcile(controls) })
    } else flush()
    void send(command)
  }
  window.addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || ![' ', 'Escape', 'p', 'r', 't'].includes(e.key)) return
    // Space activates a focused Effect Knobs button. P plays from anywhere,
    // including a dial, without taking keyboard focus away from the control.
    if (e.key === ' ' && e.target !== document.body && e.target !== document.documentElement) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'p') activate('play')
    else if (e.key === 'r') activate('record')
    else if (e.key === 't') activate('replay')
    else if (e.key === 'Escape' || state.active || state.busy || state.exporting) activate('stop')
    else activate('play')
  }, true)
  if (!initial.session.reply.host_clock) window.setInterval(async () => {
    if (polling || !(state.active || state.exporting) || state.busy) return
    polling = true
    await send({ kind: 'poll' })
    polling = false
  }, 50)
  return (a: Action) => {
    if (a._tag === 'Key') return activate(a.id)
    if (state.busy || a.epoch !== state.epoch || a.epoch !== controls.epoch) return
    const edit = dialCommand(controls.epoch, a, state.values[a.index], state.held[a.index] !== null)
    if (!edit) return
    pending.set(edit.index, { value:edit.value, id:0 })
    update({ held:reconcile(controls), confirming:false })
    if (a._tag === 'Hold') flush()
    else if (!frame) {
      // Send the leading turn immediately. Coalesce the rest per frame.
      flush()
      frame = requestAnimationFrame(flush)
    }
  }
}

const mount = document.querySelector<HTMLElement>('#app')!
request({ kind: 'poll' }).then(reply => {
  const view = panel(receive(reply))
  const first = present(view)
  Effect.gen(function* () {
    const send = controller(first, view, s => root.setProps(s))
    const root = yield* BrowserHost.mountEffect(Studio, first, mount, { onEmit: send })
    yield* Effect.never
  }).pipe(Effect.scoped, Effect.runFork)
}).catch(() => { mount.textContent = 'Open ACID PAL.app to use the native audio engine.' })
