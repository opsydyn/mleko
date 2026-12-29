// Level-matched listening only. The live editor continues to use the worklet.
// Decode the four mono masters once, before opening an output device.
import { Brand } from "./brand.ts"
import { BrowserHost, Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { Lcd, Meter, Panel, PushButton, Screw, Waveform, screwTurns, type IconName } from "@opsydyn/effect-knobs"

declare const __EVOLUTION__: boolean
declare const __STUDIO_TAKE__: boolean
declare const __FRAMES__: number
declare const __PCM__: string[]
declare const __WAVES__: { low: number[], high: number[] }[]
const tracks = __PCM__.map(encoded => {
  const pcm = atob(encoded)
  const buffer = new AudioBuffer({ length: __FRAMES__, sampleRate: 48000, numberOfChannels: 1 })
  const out = buffer.getChannelData(0)
  for (let i = 0, k = 0; i < out.length; i++, k += 3) {
    const word = pcm.charCodeAt(k) | pcm.charCodeAt(k+1) << 8 | pcm.charCodeAt(k+2) << 16
    out[i] = ((word << 8) >> 8) / 8388608
  }
  return buffer
})
const duration = __FRAMES__ / 48000
const waves = __WAVES__
const green = "#c1f959"
const amber = "#ffac52"
const evo = __EVOLUTION__
const take = typeof __STUDIO_TAKE__ !== "undefined" && __STUDIO_TAKE__
const bars = evo ? 36 : 8
const cueBars = take ? [5, 9, 17, 20, 25] : evo ? [1, 9, 17, 21, 29] : [1, 3, 5, 7]
const cueNames = take ? ["OPEN", "ACCENTS", "SLIDES", "DIP", "PEAK"] :
  evo ? ["DARK", "ACCENTS", "SLIDES", "PEAK", "RETURN"] : ["PATTERN", "ACCENTS", "OPEN", "SLIDES"]
const two = (n: number) => String(n).padStart(2, "0")
const cues = cueNames.map((name, i) => two(cueBars[i]) + "  " + name)
const grid = { beats: Array.from({length: 4 * bars}, (_, i) => i/(4*bars)), phrase: 4 }
const marks = cueBars.filter(n => n > 1).map(n => ({ at: (n-1)/bars, color: amber }))
const edition = take ? "Take 01" : evo ? "Evolution" : "Motion"
const Action = UiSchema.TaggedEnum({
  Cue: { fraction: Schema.Number },
  Key: { id: Schema.Literals(["play", "stop", "loop", "blind", "A", "B", "saw", "square"]) },
})
type Key = Extract<typeof Action.Type, { _tag: "Key" }>["id"]
const State = Schema.Struct({
  position: Schema.Number, playing: Schema.Boolean, loop: Schema.Boolean, blind: Schema.Boolean,
  b: Schema.Boolean, square: Schema.Boolean, peak: Schema.Number, fault: Schema.Boolean,
  base: Schema.Number, misses: Schema.NullOr(Schema.Number),
})
type State = typeof State.Type
const initial: State = { position: 0, playing: false, loop: true, blind: evo,
  b: false, square: false, peak: 0, fault: false, base: 0, misses: null }

const App = Html.component({
  name: "MotionAB", props: State, model: Schema.Null, message: Action, events: Action,
}).make({
  init: () => null,
  update: ($, action) => $.emit(action),
  view: h => {
    const m = h.props
    const wrap = (cls: string) => h.div.attr("class", cls)
    const label = (text: string) => h.span.attr("class", "label").children(text)
    const button = (id: Key, text: string, on?: boolean, icon?: IconName, ring = green) =>
      wrap("key " + id).key(id).children(PushButton(h, {
        key: id, props: { label: text, legend: text, shape: "Key", lit: !!on, ring, hint: text,
          ...(on === undefined ? {} : { on }), ...(icon ? { icon } : {}), ink: on ? ring : "#e1e3de" },
        onEmit: ({ _tag }) => _tag === "Pressed" ? Action.Key({ id }) : undefined,
      }))
    const fraction = m.position / duration
    const bar = Math.min(bars, 1 + Math.floor(bars * fraction))
    const pair = cueBars.findLastIndex(n => n <= bar)
    const seconds = Math.floor(m.position / 60) + ":" + two(Math.floor(m.position % 60))
    const track = 2 * Number(m.square) + Number(!m.blind && m.b)
    return wrap(evo ? "instrument matched evolution" : "instrument matched").children(
      Panel(h, { label: "Pressure " + edition + " matched listening", finish: "Brushed", colourway: "Graphite" })
        .attr("id", "plate").children(
          screwTurns("Pressure", 4).map((turn, i) =>
            wrap("fixing bolt" + i).key("s" + i).children(Screw(h, { kind: "Hex", turn }))),
          wrap("head").children(
            Brand(h, "PRESSURE", edition),
            wrap("screen").children(Lcd(h, { label: "Playback position", ink: green, fit: 251, readouts: [
              { caption: "TIME", value: seconds, digits: 4 },
              { caption: "BAR", value: two(bar), digits: 2 },
              { caption: "BPM", value: evo ? "144" : "142", digits: 3 },
            ] })),
            wrap("output").children(
              wrap("row").children(label("Output"), h.span.attr("class","db").children(
                (m.peak > 0.0001 ? (20 * Math.log10(m.peak)).toFixed(1) : "−∞") + " dBFS")),
              wrap("meter").children(Meter(h, { label: "Output peak", level: m.peak, orientation: "Horizontal", segments: 26 })),
              wrap("row small").children(h.span.children("48 kHz"), h.span.children("24 BIT"), h.span.children("−22 LUFS")),
            ),
          ),
          wrap("timeline").children(Waveform(h, {
            key: "audio", props: { ...waves[track], label: edition + " waveform", valueText: "Bar " + bar + " of " + bars,
              progress: fraction, grid, marks, fill: true },
            onEmit: ({ position }) => Action.Cue({ fraction: position }),
          })),
          wrap("timelineInfo row").children(h.span.children("0:00"), h.span.children(bars + " BARS   /   " + (evo && m.blind ? "BLIND A/B" : "MATCHED A/B")), h.span.children(evo ? "1:00" : "0:13.52")),
          wrap("transport").children(
            wrap("group").children(label("Transport"), wrap("keys").children(
              button("play", m.playing ? "PAUSE" : "PLAY", m.playing, m.playing ? "pause" : "play"),
              button("stop", "STOP", undefined, "stop"), button("loop", "LOOP", m.loop, "loop"))),
            wrap("group").children(label("Jump to bar"), wrap("keys").children(cues.map((text, i) =>
              wrap("key cue" + i).key(text).children(PushButton(h, {
                key: text, props: { label: text, legend: text, shape: "Key", ring: amber, lit: pair === i,
                  hint: "Go to bar " + cueBars[i], ink: pair === i ? amber : "#e1e3de" },
                onEmit: ({ _tag }) => _tag === "Pressed" ? Action.Cue({ fraction: (cueBars[i] - 1) / bars }) : undefined,
              }))))),
          ),
          wrap("bottom fitted").children(
            wrap("group").children(label(take ? "Evolution   /   knob automation" : evo ? "Evolution   /   accents & slides" : "Fitted voice   /   resonance & accent"), wrap("keys").children(
              button("A", m.blind ? "X" : take ? "A  SCORE" : evo ? "A  FITTED" : "A  PREVIOUS", !m.b),
              button("B", m.blind ? "Y" : take ? "B  TAKE" : evo ? "B  EVOLUTION" : "B  REVISED", m.b),
              button("blind", m.blind ? "REVEAL" : "BLIND", m.blind, undefined, amber))),
            wrap("group").children(label("Oscillator"), wrap("keys").children(
              button("saw", "SAW", !m.square), button("square", "SQUARE", m.square))),
          ),
          wrap("hint").children(
            h.span.attr("class", m.fault ? "warning" : "").children(m.fault ? "Could not open audio. Try this file in a current browser."
              : take && m.blind ? "Jump to bar 5 or 20. Switch X and Y on the beat, then reveal."
              : take ? "A follows the score. B adds a scripted pass on all five knobs."
              : m.blind ? (evo ? "Compare X and Y on the same beat. Reveal keeps your choice playing." : "Press Reveal to see which voice is playing.")
              : evo ? "A is the previous calibration. B couples the accent sweep to the amplifier." : "Switch voices on the same beat. Try the three accents in bar 3."),
            h.span.attr("class", m.misses ? "trim warning" : "trim").children(m.base
              ? "BASE " + m.base + "   /   UNDERRUNS " + (m.misses ?? "N/A") : "48 kHz   /   −22 LUFS"),
          ),
        ),
      wrap("shortcuts").children([["Space", "Play / Pause"], [evo && m.blind ? "X Y" : "A B", "Compare"], ["1 2", "Oscillator"], ["L", "Loop"]]
        .map(([key, text]) => h.span.key(key).children(h.kbd.children(key), text))),
    )
  },
})

type Audio = AudioContext & { playbackStats?: { underrunEvents: number } }
type Pass = { start: number, offset: number, master: GainNode, sources: AudioBufferSourceNode[], gains: GainNode[] }

function control(show: (state: State) => void) {
  let state = initial
  let swap = initial.blind && Math.random() < 0.5
  let audio: Audio | undefined
  let meter: AnalyserNode | undefined
  let active: Pass | undefined
  let timer = 0
  let generation = 0
  const samples = new Float32Array(4096)
  const update = (changes: Partial<State>) => { state = { ...state, ...changes }; show(state) }
  const chosen = () => 2 * Number(state.square) + Number(state.b !== swap)
  const position = () => {
    if (!audio || !active) return state.position
    const t = active.offset + Math.max(0, audio.currentTime - active.start)
    return state.loop ? t % duration : Math.min(t, duration)
  }
  function poll() {
    if (!audio || !meter || !active) return
    meter.getFloatTimeDomainData(samples)
    let peak = 0
    for (const x of samples) peak = Math.max(peak, Math.abs(x))
    update({ position: position(), peak, base: Math.round(audio.baseLatency * audio.sampleRate),
      misses: audio.playbackStats?.underrunEvents ?? null })
  }
  function fade(param: AudioParam, target: number, at: number, seconds: number) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(at)
    else {
      const v = param.value
      param.cancelScheduledValues(at)
      param.setValueAtTime(v, at)
    }
    param.linearRampToValueAtTime(target, at + seconds)
  }
  function pause(offset: number) {
    generation++
    window.clearInterval(timer)
    if (active && audio) {
      const now = audio.currentTime
      fade(active.master.gain, 0, now, 0.005)
      for (const source of active.sources) source.stop(now + 0.006)
      active = undefined
    }
    update({ position: offset, playing: false, peak: 0 })
  }
  async function play() {
    const ticket = ++generation
    update({ playing: true, fault: false })
    try {
      if (!audio) {
        audio = new AudioContext({ sampleRate: 48000, latencyHint: 512 / 48000 })
        meter = audio.createAnalyser()
        meter.fftSize = samples.length
        meter.connect(audio.destination)
      }
      await audio.resume()
      if (ticket !== generation) return
      const context = audio
      const master = context.createGain()
      master.connect(meter!)
      const gains = tracks.map((_, i) => {
        const fader = context.createGain()
        fader.gain.value = Number(i === chosen())
        fader.connect(master)
        return fader
      })
      const sources = tracks.map((buffer, i) => {
        const source = context.createBufferSource()
        source.buffer = buffer
        source.loop = state.loop
        source.connect(gains[i])
        return source
      })
      // Simultaneous sources on the browser clock. Switching changes only
      // the four gains, independent of the display timer and of JS latency.
      const offset = state.position >= duration ? 0 : state.position
      const start = context.currentTime + 0.030
      active = { start, offset, master, sources, gains }
      master.gain.setValueAtTime(0, start)
      master.gain.linearRampToValueAtTime(1, start + 0.005)
      sources[0].onended = () => {
        master.disconnect()
        if (ticket !== generation) return
        poll()
        active = undefined
        pause(0)
      }
      for (const source of sources) source.start(start, offset)
      timer = window.setInterval(poll, 90)
      poll()
    } catch {
      if (ticket !== generation) return
      pause(state.position)
      update({ fault: true })
    }
  }
  function send(action: typeof Action.Type) {
    if (action._tag === "Cue") {
      const resume = state.playing
      const frame = Math.round(Math.max(0, Math.min(1, action.fraction)) * __FRAMES__)
      pause(frame / 48000)
      if (resume) void play()
      return
    }
    switch (action.id) {
      case "play": return state.playing ? pause(position()) : void play()
      case "stop": return pause(0)
      case "loop": {
        const offset = position()
        const loop = !state.loop
        if (active && audio) {
          // Retain the phase of this lap when turning looping off.
          active.offset = offset
          active.start = Math.max(audio.currentTime, active.start)
          for (const source of active.sources) source.loop = loop
        }
        return update({ loop, position: offset })
      }
      case "blind": {
        const selected = state.b !== swap
        swap = !state.blind && Math.random() < 0.5
        update({ blind: !state.blind, b: state.blind ? selected : false })
        break
      }
      case "A": case "B": update({ b: action.id === "B" }); break
      case "saw": case "square": update({ square: action.id === "square" }); break
    }
    if (active && audio) {
      const at = audio.currentTime
      const index = chosen()
      active.gains.forEach((node, i) => fade(node.gain, Number(i === index), at, 0.008))
    }
  }
  const keys: Record<string, Key> = { " ": "play", escape: "stop", l: "loop", x: "A", y: "B", a: "A", b: "B", "1": "saw", "2": "square" }
  window.addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
    const id = keys[e.key.toLowerCase()]
    if (!id) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) send(Action.Key({ id }))
  }, true)
  return send
}

Effect.gen(function* () {
  const send = control(state => root.setProps(state))
  const root = yield* BrowserHost.mountEffect(App, initial, document.querySelector<HTMLElement>("#app")!,
    { onEmit: send })
  yield* Effect.never
}).pipe(Effect.scoped, Effect.runFork)
