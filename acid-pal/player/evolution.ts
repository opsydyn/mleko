// Standalone single-voice performance. All music runs on the Rust clock.
import { Brand } from "./brand.ts"
import { BrowserHost, Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { Lcd, Meter, Panel, Screw, screwTurns } from "@opsydyn/effect-knobs"
import { voiceControls } from "./voice-controls.ts"

declare const __SOLO_WASM__: string
declare const __SOLO_JS__: string
declare const __SOLO_INITIAL__: number[]
declare const __SOLO_GAINS__: number[]

const green = "#c1f959"
const rate = 48000
const length = rate * 60
const controls = __SOLO_INITIAL__
const gains = __SOLO_GAINS__
const two = (v: number) => String(v).padStart(2, "0")
const Action = UiSchema.TaggedEnum({
  Key: { id: Schema.Literals(["play", "stop", "saw", "square", "small", "standard", "reset"]) },
  Turn: { index: Schema.Number, value: Schema.Number },
  Hold: { index: Schema.Number },
})
type Action = typeof Action.Type
const State = Schema.Struct({
  frame: Schema.Number, active: Schema.Boolean, square: Schema.Boolean, small: Schema.Boolean,
  peak: Schema.Number, message: Schema.String, base: Schema.Number, misses: Schema.NullOr(Schema.Number),
  values: Schema.Array(Schema.Number), held: Schema.Array(Schema.NullOr(Schema.Number)),
})
type State = typeof State.Type
const initial: State = { frame: 0, active: false, square: false, small: false, peak: 0,
  message: "", base: 0, misses: null, values: controls, held: [null,null,null,null,null] }

const Instrument = Html.component({
  name: "Evolution", props: State, model: Schema.Null, message: Action, events: Action,
}).make({
  init: () => null,
  update: ($, action) => $.emit(action),
  view: h => {
    const m = h.props
    const bar = Math.min(36, Math.floor(m.frame / 80000) + 1)
    const seconds = Math.floor(m.frame / rate)
    const wrap = (cls: string) => h.div.attr("class", cls)
    const label = (value: string) => h.span.attr("class","label").children(value)
    const { button, knobs } = voiceControls<Action>(h, m,
      (index, value) => Action.Turn({ index, value }), index => Action.Hold({ index }))
    return wrap("instrument solo").children(
      Panel(h,{label: "Pressure Evolution live", finish:"Brushed", colourway:"Graphite"}).attr("id","plate").children(
        screwTurns("Pressure",4).map((turn,i) => wrap("fixing bolt"+i).key("s"+i).children(Screw(h,{kind:"Hex",turn}))),
        wrap("head").children(
          Brand(h, "PRESSURE", "EVOLUTION"),
          wrap("screen").children(Lcd(h, {label: "Live position", ink:green, fit:251, readouts:[
            {caption:"TIME", value: Math.floor(seconds/60) + ":" + two(seconds%60), digits:4},
            {caption:"BAR", value:two(bar), digits:2},
            {caption:"BPM", value:"144", digits:3},
          ]})),
          wrap("output").children(
            wrap("row").children(label("Output"),h.span.attr("class","db").children(
              (m.peak > 0.0001 ? (20*Math.log10(m.peak)).toFixed(1) : "−∞")+" dBFS")),
            wrap("meter").children(Meter(h,{label:"Output peak",level:m.peak,orientation:"Horizontal",segments:26})),
            wrap("row small").children(h.span.children("48 kHz"),h.span.children("MONO"),h.span.children("LIVE")))),
        wrap("bank").children(knobs),
        wrap("bottom soloTools").children(
          wrap("group").children(label("Transport"),wrap("keys").children(
            button("play","PLAY",Action.Key({id:"play"}),m.active,m.active,"play"),
            button("stop","STOP",Action.Key({id:"stop"}),undefined,false,"stop"),
            button("reset","RESET",Action.Key({id:"reset"}),undefined,false,undefined,"Return all knobs to the score"))),
          wrap("group").children(label("Oscillator"),wrap("keys").children(
            button("saw","SAW",Action.Key({id:"saw"}),!m.square,m.active),
            button("square","SQUARE",Action.Key({id:"square"}),m.square,m.active))),
          wrap("group").children(label("Request frames"),wrap("keys").children(
            button("standard","512",Action.Key({id:"standard"}),!m.small,m.active),
            button("small","256",Action.Key({id:"small"}),m.small,m.active)))),
        wrap("hint").children(
          h.span.children(m.message || (m.active ? "Press HOLD to return a knob to the score. Stop to change wave or buffer."
            : "Evolution live   /   Turn any knob to override the score. Space plays or stops.")),
          h.span.attr("class",m.misses ? "trim warning" : "trim").children(m.base
            ? "BASE " + m.base + "   /   UNDERRUNS " + (m.misses ?? "N/A") : "36 BARS   /   1:00"))))
  },
})

type Context = AudioContext & { playbackStats?: { underrunEvents: number } }
type Pass = { audio: Context, node?: AudioWorkletNode, gain?: GainNode, poll?: number, timeout?: number }
function controller(show: (state: State) => void) {
  let state = initial
  let live: Pass | undefined
  let compiled: WebAssembly.Module | undefined
  const update = (patch: Partial<State>) => { state = {...state,...patch}; show(state) }
  const stop = (message = "", done = false) => {
    const pass = live
    live = undefined
    if (pass) {
      const { audio, node, gain } = pass
      window.clearInterval(pass.poll)
      window.clearTimeout(pass.timeout)
      if (gain) {
        const t = audio.currentTime
        gain.gain.cancelScheduledValues(t)
        gain.gain.setValueAtTime(gain.gain.value,t)
        gain.gain.linearRampToValueAtTime(0,t+.005)
      }
      window.setTimeout(() => {
        node?.port.postMessage("close")
        node?.disconnect()
        if (audio.state !== "closed") void audio.close()
      }, 70 + (audio.outputLatency || 0)*1000)
    }
    update({active:false, frame:done ? length : 0, peak:0, values:controls, message})
  }
  const play = async () => {
    if (live) return
    let pass: Pass | undefined
    update({active:true, frame:0, message:"Preparing the live voice…",base:0,misses:null})
    try {
      const audio: Context = new AudioContext({ sampleRate:rate, latencyHint:(state.small?256:512)/rate })
      const current: Pass = { audio }
      pass = current
      live = current
      const fail = () => {
        if (live === current) stop("Live audio failed. Open this file in a current browser with AudioWorklet enabled.")
      }
      current.timeout = window.setTimeout(fail, 9000)
      const url = URL.createObjectURL(new Blob([__SOLO_JS__], {type:"text/javascript"}))
      try {
        const [module] = await Promise.all([
          compiled ?? WebAssembly.compile(Uint8Array.from(atob(__SOLO_WASM__), c => c.charCodeAt(0))),
          audio.resume(), audio.audioWorklet.addModule(url),
        ])
        compiled = module
      } finally { URL.revokeObjectURL(url) }
      if (live !== current) return
      const node = new AudioWorkletNode(audio,"acid-pal-solo",{
        numberOfInputs:0,outputChannelCount:[1],processorOptions:{module:compiled,square:state.square},
      })
      const gain = audio.createGain()
      const trim = gains[Number(state.square)]
      gain.gain.value = trim
      current.node = node
      current.gain = gain
      node.onprocessorerror = fail
      node.port.onmessage = ({data}) => {
        if (live !== current) return
        if (data === "ready") {
          window.clearTimeout(current.timeout)
          state.held.forEach((v,i) => { if (v !== null) node.port.postMessage([i,v]) })
          node.connect(gain).connect(audio.destination)
          node.port.postMessage("play")
          current.poll = window.setInterval(() => node.port.postMessage("read"),90)
          update({message:""})
        } else {
          update({ frame:data.frame, values:data.values, peak:data.peak*trim,
            base:Math.round(audio.baseLatency*audio.sampleRate), misses:audio.playbackStats?.underrunEvents ?? null })
          if (data.frame === length) stop("Performance complete. Press Play to restart.",true)
        }
      }
    } catch {
      if (live === pass) stop("Could not start live audio. Try a current browser with a 48 kHz output.")
    }
  }
  function send(action: Action) {
    const held = [...state.held]
    const set = (i: number,v: number|null) => {
      held[i]=v
      live?.node?.port.postMessage([i,v])
    }
    if (action._tag === "Turn") set(action.index,action.value)
    else if (action._tag === "Hold") set(action.index,held[action.index] === null ? state.values[action.index] : null)
    else switch (action.id) {
      case "play": return void play()
      case "stop": return stop()
      case "reset": held.forEach((_,i)=>set(i,null)); break
      case "saw": case "square": if (!live) update({square:action.id === "square"}); return
      case "small": case "standard": if (!live) update({small:action.id === "small"}); return
    }
    update({held})
  }
  window.addEventListener("keydown", e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key !== " ") return
    e.preventDefault()
    e.stopPropagation()
    send(Action.Key({id:live ? "stop" : "play"}))
  },true)
  return send
}

Effect.gen(function* () {
  const send = controller(s => root.setProps(s))
  const root = yield* BrowserHost.mountEffect(Instrument,initial,document.querySelector<HTMLElement>("#app")!,{onEmit:send})
  yield* Effect.never
}).pipe(Effect.scoped,Effect.runFork)
