import { Brand } from "./brand.ts"
import { BrowserHost, Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { Lcd, Led, Meter, Panel, PushButton, Screw, screwTurns } from "@opsydyn/effect-knobs"
import { length, motion, Pass, run } from "./pass.ts"

const duration = (length / 48000).toFixed(2)
const sound = motion ? "Pressure Motion B Fitted Saw" : "Pressure B Sweep Saw"
const green = "#c1f959"
const amber = "#ffac52"
const Action = UiSchema.TaggedEnum({
  Key: { id: Schema.Literals(["both", "large", "small", "stop", "save"]) },
})
type Key = typeof Action.Type["id"]
const State = Schema.Struct({
  running: Schema.Number, peak: Schema.Number, status: Schema.String,
  current: Schema.NullOr(Pass), results: Schema.Array(Pass),
})
type State = typeof State.Type
const initial: State = {
  running: 0, peak: 0, status: "Start at low volume. Each pass plays the same " + duration + " s demo.",
  current: null, results: [],
}

const App = Html.component({
  name: "OutputCheck", props: State, model: Schema.Null, message: Action, events: Action,
}).make({
  init: () => null,
  update: ($, action) => $.emit(action),
  view: h => {
    const m = h.props
    const wrap = (cls: string) => h.div.attr("class", cls)
    const busy = m.running !== 0
    const row = m.current ?? m.results.at(-1)
    const seconds = Math.floor(((busy ? m.current : row)?.rendered ?? 0) / 48000)
    const button = (key: Key, name: string, on = false) =>
      wrap("key " + key).key(key).children(PushButton(h, {
        key, props: {
          disabled: key === "stop" ? !busy : busy || key === "save" && !m.results.length,
          label: name, legend: name, shape: "Key", ring: on ? amber : green, lit: on,
          ink: on ? amber : "#e1e3de", hint: name,
        },
        onEmit: ({ _tag }) => _tag === "Pressed" ? Action.Key({ id: key }) : undefined,
      }))
    const pass = (hint: number) => {
      const active = hint === m.running
      const item = active ? m.current : m.results.findLast(r => r.hintFrames === hint)
      const stat = (x: number | null | undefined) => x === null ? "N/A" : x === undefined ? "–" : String(x)
      return wrap(active ? "readings active" : "readings").key(String(hint)).children(
        h.span.children(Led(h, { on: !!item, color: active ? amber : green }), String(hint)),
        h.span.attr("class", item?.baseFrames && item.baseFrames !== hint ? "warning" : "").children(stat(item?.baseFrames)),
        h.span.children(item && item.quantumMin !== item.quantumMax
          ? item.quantumMin + "–" + item.quantumMax : stat(item?.quantumMax)),
        h.span.attr("class", item?.underruns ? "warning" : "").children(stat(item?.underruns)),
        h.span.children(stat(item?.missedMs)),
      )
    }
    return wrap("instrument check").children(
      Panel(h, { label: "Audio output check", finish: "Brushed", colourway: "Graphite" })
        .attr("id", "plate").children(
          screwTurns("Output", 4).map((turn, i) =>
            wrap("fixing bolt" + i).key("s" + i).children(Screw(h, { kind: "Hex", turn }))),
          wrap("checkHead").children(
            Brand(h, "OUTPUT CHECK"),
            Lcd(h, { label: "Playback progress", ink: green, fit: 230, readouts: [
              { caption: "REQUEST", value: busy ? String(m.running) : row ? String(row.hintFrames) : "---", digits: 3 },
              { caption: "ELAPSED", value: "0:" + String(seconds).padStart(2, "0"), digits: 4 },
            ] }),
          ),
          wrap("row small").children(h.span.children(motion ? "MOTION  /  B FITTED  /  SAW" : "PRESSURE  /  B SWEEP  /  SAW"),
            h.span.children(row ? (row.simd ? "SIMD" : "SCALAR") + "  /  " + row.rate / 1000 + " kHz" : "48 kHz  /  MONO")),
          wrap("meter").children(Meter(h, { label: "Output peak", level: m.peak, orientation: "Horizontal", segments: 50 })),
          wrap("checkTable").children(
            wrap("readings columns").children(["Request", "Base", "Block", "Underruns", "Lost ms"].map(t => h.span.key(t).children(t))),
            pass(512), pass(256),
          ),
          wrap("keys checkKeys").children(
            button("both", "RUN BOTH"), button("large", "512", m.running === 512),
            button("small", "256", m.running === 256), button("stop", "STOP"), button("save", "SAVE JSON"),
          ),
          wrap("checkStatus").attr("role", "status").children(m.status),
          wrap("checkInfo").children(
            "Request, browser base latency and worklet block size are in frames. The browser chooses its own buffer. N/A means a measurement is unavailable.",
          ),
        ),
      wrap("checkNote").children("Keep this tab visible. Audio and reports stay on this device."),
    )
  },
})

function controller(show: (state: State) => void) {
  let state = initial
  let stopping: AbortController | undefined
  const update = (changes: Partial<State>) => { state = { ...state, ...changes }; show(state) }
  async function start(hints: number[]) {
    const sequence = stopping = new AbortController()
    let status = ""
    try {
      for (const hint of hints) {
        update({ running: hint, current: null, peak: 0, status: "Opening audio at " + hint + " frames…" })
        const row = await run(hint, sequence.signal, (current, peak) => {
          update({ current, peak, status: "Playing Pressure  ·  " + (current.rendered / 48000).toFixed(1) + " / " + duration + " s" })
        })
        if (sequence.signal.aborted) throw new Error("Stopped")
        update({ results: [...state.results, row] })
      }
      const recent = state.results.slice(-hints.length)
      const mismatch = recent.find(r => r.baseFrames !== null && r.baseFrames !== r.hintFrames)
      status = recent.some(r => r.hidden) ? "Completed with the tab hidden for part of the test. Repeat in the foreground."
        : recent.some(r => r.underruns === null) ? "Complete. This browser does not expose underrun counts."
        : mismatch ? "Complete. Requested " + mismatch.hintFrames + " frames. The browser reported " + mismatch.baseFrames + "."
        : "Complete. Save JSON to keep your results."
    } catch (error) {
      status = sequence.signal.aborted ? "Stopped. Incomplete passes are excluded."
        : "Audio test failed. " + (error instanceof Error ? error.message : "Check the output device.")
    } finally {
      stopping = undefined
      update({ running: 0, current: null, peak: 0, status })
    }
  }
  return ({ id }: typeof Action.Type) => {
    if (id === "stop") return stopping?.abort()
    if (state.running) return
    if (id === "save") {
      const report = { format: "acid-pal/output-check/1", sound,
        framesPerPass: length, results: state.results }
      const file = new Blob([JSON.stringify(report, null, 2)], {type: "application/json"})
      const anchor = document.createElement("a")
      anchor.href = URL.createObjectURL(file)
      anchor.download = motion ? "Pressure-Motion-output.json" : "Pressure-output.json"
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(anchor.href), 60000)
    } else {
      void start(id === "both" ? [512, 256] : [id === "large" ? 512 : 256])
    }
  }
}

Effect.gen(function* () {
  const send = controller(state => root.setProps(state))
  const root = yield* BrowserHost.mountEffect(App, initial, document.querySelector<HTMLElement>("#app")!,
    { onEmit: send })
  yield* Effect.never
}).pipe(Effect.scoped, Effect.runFork)
