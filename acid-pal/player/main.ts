import { Brand } from "./brand.ts"
import { BrowserHost, Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import {
  Knob, Lcd, Led, Meter, Panel, PushButton, Screw, Waveform, scaleMarks, screwTurns, type IconName,
} from "@opsydyn/effect-knobs"
import { Action, State, barAt, channels, controller, currentPattern, initial, score, time } from "./console.ts"
import { letter, maxBars } from "./patterns.ts"

const green = "#c1f959"
const amber = "#ffac52"
const cues = [[1, "Intro"], [17, "Sweep"], [29, "Accents"], [37, "Slides"]] as const
const marks = cues.slice(1).map(([bar]) => ({ at: (bar - 1) / score.bars.length, color: amber }))
const grid = { beats: Array.from({ length: score.bars.length * 4 }, (_, i) => i / (score.bars.length * 4)), phrase: 4 }
const scales = channels.map(range => scaleMarks(range, 21).map(({ value }, i) => {
  if (i % 10) return { value }
  const v = Math.round(range.unit === "%" ? value * 100 : value)
  return { value, label: v >= 1000 ? (v / 1000) + "k" : String(v) }
}))
const two = (n: number) => String(n).padStart(2, "0")

function help(m: State, bar: number) {
  if (m.waiting && m.pass === 1) return "Armed. Recording starts at the next bar. Press Cancel to keep the last take."
  if (m.pass === 1) return "Turn any knob. Recording ends after one pass through the order."
  if (m.pass === 2) return "Replaying a frozen copy. Override a knob for this pass. Stop returns to your patterns."
  if (m.seed) return "Amber steps changed. Try another variation, keep a copy or revert to the original."
  if (m.notice) return m.notice
  if (m.exporting) return "Rendering and measuring both WAVs…"
  if (m.incoming) return "Replace the eight patterns and chain with this bank? Cancel keeps your current bank."
  if (m.draft) return "Tap saved patterns in order. Repeat any pad. Run saves and plays the chain."
  if (m.copy) return "Pick a destination for this copy. Press Copy again to cancel."
  if (m.editing && m.storage === "session") return "Browser storage unavailable. Save Bank before closing."
  if (m.editing) return m.slot ? "Named patterns save as you edit. Tap another pad to switch at the next bar."
    : "Demo plays eight bars. T records, P replays and V previews a variation."
  if (m.mode === 1) return "Turning a knob records it. Finish ends the take early."
  if (m.repeat === 3) {
    const voices = m.blind ? "X and Y" : "A and B"
    return (m.playing ? "" : "Press Play. ") + voices + (m.mode === 2
      ? " switch at the start of each replay." : " switch every two bars. Turn a knob to take over.")
  }
  if (m.mode === 2) return "Replaying your moves. Turn any knob to take over."
  const notes = score.bars[bar - 1]
  if (!notes.ordinary && m.held[3] !== null) return "Accents use a fixed decay. Try bar 17 to hear both note types."
  if (!notes.accented && m.held[4] !== null) return "This bar has no accents. Try bar 29 to hear the accent sweep."
  if (!m.length && !m.playing && !m.frame && !m.held.some(v => v !== null)) return score.fitted
    ? "Try 29 Accents, Auto A/B and Play to compare the same two bars."
    : "Play the full score or press Demo for a 24-bar knob performance."
  return m.held.some(v => v !== null)
    ? "Press HOLD to return that knob to the score."
    : "Drag up or down to hold a value. Shift for fine control."
}

const App = Html.component({
  name: "Pressure", props: State, model: Schema.Null, message: Action, events: Action,
}).make({
  init: () => null,
  update: ($, action) => $.emit(action),
  view: h => {
    const m = h.props
    const bar = (m.editing ? m.editBar : barAt(m.frame)) + 1
    const isVariation = m.seed > 0
    const busy = !!m.draft || !!m.copy || m.loading
    const locked = m.pass !== 0 || isVariation
    const lockedKeys = ["copy", "chain", "run", "back", "down", "up", "higher", "lower", "shorter", "longer",
      "emphasis", "slide", "rest", "tie", "undo", "openBank", "saveBank", "line", "bounce"]
    const held = m.held.some(v => v !== null)
    const wrap = (cls: string) => h.div.attr("class", cls)
    const label = (text: string) => h.span.attr("class", "label").children(text)
    const button = (
      key: string, name: string, legend: string, action: typeof Action.Type,
      on?: boolean, icon?: IconName, ring = green,
    ) => wrap("key " + key).key(key).children(PushButton(h, {
      key,
      props: {
        disabled: locked && (key.startsWith("pad") || lockedKeys.includes(key)) ||
          m.pass !== 0 && (key === "edit" || key.startsWith("cue")) ||
          key === "play" && (m.pass === 1 || m.waiting) ||
          key === "motionRec" && (busy || isVariation || m.pass === 2) ||
          key.startsWith("motion") && key !== "motionRec" && (locked || busy) ||
          ["motionSave", "motionReplay", "motionZip"].includes(key) && !m.motionFrames ||
          key === "motionZip" && (m.playing || m.exporting || m.blind) ||
          key === "motionOpen" && m.playing ||
          ["vary", "keep", "revert"].includes(key) && (busy || m.pass !== 0 || (key !== "vary" && !isVariation)) ||
          !!m.incoming && !["saveBank", "openBank", "edit"].includes(key) ||
          key === "openBank" && m.playing || key === "bounce" && (m.playing || m.exporting || m.blind) ||
          key === "back" && !m.draft?.length || key === "run" && !!m.draft && m.draft.length < 2 ||
          key.startsWith("pad") && !!m.draft && !m.bank.slots[Number(key.slice(3)) - 1] ||
          m.editing && ["record", "load", "pair", "alternate", "repeat", "replay", "export"].includes(key) ||
          key === "edit" && recording || key === "tie" && !m.cursor ||
          key === "replay" && (recording || m.loading) || key === "export" && (recording || m.length === 0) ||
          key === "export" && m.exporting || key === "load" && (m.playing || m.loading) ||
          key === "record" && m.loading || (key === "filter" || key === "accent") && m.blind,
        label: name, legend, shape: "Key", ring, lit: key === "mode" || !!on, hint: name,
        ink: key === "mode" || on ? ring : "#e1e3de",
        ...(on !== undefined ? { on } : {}), ...(icon ? { icon } : {}),
      },
      onEmit: ({ _tag }) => _tag === "Pressed" ? action : undefined,
    }))
    const key = (id: Extract<typeof Action.Type, { _tag: "Key" }>["id"]) => Action.Key({ id })
    const a = m.blind ? "X" : score.fitted || m.accent ? "A  DIRECT" : "A  ORIGINAL"
    const b = m.blind ? "Y" : score.fitted ? "B  FITTED" : m.accent ? "B  SWEEP" : "B  REVISED"
    const recording = m.mode === 1
    const motion = (id: Extract<typeof Action.Type, { _tag: "Motion" }>["id"]) => Action.Motion({ id })
    const motionStatus = m.pass === 1 ? m.waiting ? "Armed   /   next bar" : "Rec   /   " + m.count + " moves"
      : m.pass === 2 ? "Replay   /   " + m.count + " moves"
      : m.motionFrames ? "Take   /   " + (m.motionFrames / 48000).toFixed(2) + " s   /   " + m.motionCount + " moves"
      : "Knob recording   /   One pass"
    const takeStatus = recording ? "REC  /  " + m.count + " MOVES" :
      m.length ? "TAKE  " + two(m.takeBar + 1) + "  /  " + (m.length / 48000).toFixed(1) + " s  /  " + m.count + " MOVES" :
      "REFERENCE  /  48 BARS"
    const cells = currentPattern(m).cells
    const current = cells[m.cursor]
    const memory = (id: Extract<typeof Action.Type, { _tag: "Memory" }>["id"]) => Action.Memory({ id })
    const chain = m.draft ?? m.bank.chain
    const chaining = m.order.length > 1 && !m.queued
    const status = isVariation ? "Variation  " + two(m.seed) : m.replace ? "Press " + letter(m.replace) + " again to replace" :
      m.copy ? "Copy to pad" : m.draft ? "Choose pads" :
      (m.slot ? (m.playing ? "Playing " : "Ready ") + letter(m.slot) : "Scratch") + (m.queued ? "  →  " + letter(m.queued) : "")
    const pads = () => wrap("patterns").children(
      wrap("group").children(
        wrap("row").children(label("Patterns"), h.span.attr("class", "padStatus").children(status)),
        wrap("keys").children(m.bank.slots.map((pattern, i) => {
          const slot = i + 1
          const name = letter(slot)
          const special = m.replace === slot || m.queued === slot
          return button("pad" + slot, (m.copy || !pattern ? "Copy to " : m.draft ? "Append " : "Launch ") + name,
            name + (pattern ? "" : "+"), Action.Pad({ slot }), m.slot === slot || special, undefined, special ? amber : green)
        }))),
      wrap("group").children(
        wrap("row").children(label(m.draft ? "New " + chain.length + " / " + maxBars : "Chain"),
          wrap("order").children(chain.map((n, i) =>
            h.span.key("bar" + i).attr("class", !m.draft && chaining && i === m.position ? "now" : "").children(letter(n))))),
        wrap("keys").children(
          button("copy", "Copy the displayed pattern", m.copy ? "CANCEL" : "COPY", memory("copy"), !!m.copy, undefined, amber),
          button("chain", "Build a new chain", m.draft ? "CANCEL" : "CHAIN", memory("chain"), !!m.draft, undefined, amber),
          button("back", "Remove last bar", "BACK", memory("back")),
          button("run", "Play the pattern chain", "RUN", memory("run"), chaining, "play"),
        )),
    )
    const pitch = (n: number) =>
      ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][n % 12] + (Math.floor(n / 12) - 1)
    const editor = () => {
      const tool = (id: Extract<typeof Action.Type, { _tag: "Edit" }>["id"], name: string, on?: boolean) =>
        button(id, name, name, Action.Edit({ id }), on, undefined, amber)
      const note = current.kind === "note"
      return wrap("editor").children(
        pads(),
        wrap("cells").children(cells.map((s, i) => {
          const value = s.kind === "note" ? pitch(s.pitch) : s.kind === "rest" ? "–" : "TIE"
          const flags = s.kind === "note" ? (s.accent ? "A" : " ·") + (s.slide ? " S" : " ·") : "· ·"
          return wrap(m.changed.includes(i) ? "cell adjusted" : "cell").key("cell" + i).children(
            wrap("num").children(Led(h, { on: m.playing && i === m.step, color: green }), two(i + 1)),
            button("step" + i, "Step " + (i + 1) + " " + value, value, Action.Step({ index: i }),
              i === m.cursor, undefined, amber),
            h.span.attr("class", "flags").children(flags),
          )
        })),
        wrap("editTools").children(
          wrap("group").children(label("Step " + two(m.cursor + 1) + "   /   " + pitch(current.pitch) +
            "   /   Gate " + current.gate + " of 12"), wrap("keys").children(
            tool("down", "NOTE −"), tool("up", "NOTE +"), tool("lower", "OCT −"), tool("higher", "OCT +"),
            tool("shorter", "GATE −"), tool("longer", "GATE +"),
          )),
          wrap("group").children(label("Articulation"), wrap("keys").children(
            tool("emphasis", "ACC", note && current.accent), tool("slide", "SLIDE", note && current.slide),
            tool("rest", "REST", current.kind === "rest"), tool("tie", "TIE", current.kind === "tie"),
            tool("undo", "RESET"),
          )),
        ),
      )
    }
    const knobs = channels.map(({ label: name, unit, ...range }, index) => {
      const held = m.held[index] !== null
      const value = m.held[index] ?? m.values[index]
      const digits = Math.round(value * (unit === "%" ? 100 : 1))
      const valueText = digits + " " + unit
      return wrap(held ? "channel manual" : "channel").key(name).children(
        h.div.attr("class", "name").children(name),
        wrap("dial").children(Knob(h, {
          key: name,
          props: {
            ...range, label: name, valueText, value, rest: range.min, scale: scales[index], feedback: false,
          },
          onEmit: ({ value }) => Action.Turn({ index, value }),
        })),
        h.output.attr("class", "value").children(String(digits), h.span.children(unit)),
        button("mode", (held ? "Restore automation for " : "Hold ") + name, held ? "HOLD" : "AUTO",
          Action.Hold({ index }), held, undefined, held ? amber : green),
      )
    })
    return wrap("instrument").children(
      Panel(h, { label: "Pressure live filter comparison", finish: "Brushed", colourway: "Graphite" })
        .attr("id", "plate").children(
          screwTurns("Pressure", 4).map((turn, i) =>
            wrap("fixing bolt" + i).key("s" + i).children(Screw(h, { kind: "Hex", turn }))),
          wrap("head").children(
            Brand(h, "PRESSURE", score.fitted ? "FIT" : ""),
            wrap("screen").children(
              Lcd(h, { label: "Transport display", ink: green, fit: 251, readouts: [
                { caption: "TIME", value: time(m.frame), digits: 4 },
                { caption: "BAR", value: two(m.pass && !m.waiting ? m.position + 1 : bar), digits: 2 },
                { caption: "BPM", value: String(score.bpm), digits: 3 },
              ] }),
            ),
            wrap("output").children(
              wrap("row").children(label("Output"), h.span.attr("class", "db").children(
                (m.peak > 0.0001 ? (20 * Math.log10(m.peak)).toFixed(1) : "−∞") + " dBFS",
              )),
              wrap("meter").children(Meter(h, {
                label: "Output peak", level: m.peak, orientation: "Horizontal", segments: 26,
              })),
              wrap("row small").children(
                h.span.children("48 kHz"),
                h.span.attr("title", "Browser base latency").children(
                  m.baseLatency ? (1000 * m.baseLatency).toFixed(1) + " ms" : "Mono"),
                h.span.attr("title", "Underruns reported by this AudioContext since startup")
                  .attr("class", m.underruns ? "warning" : "")
                  .children(m.underruns === null ? "4× OS" :
                    m.underruns + (m.underruns === 1 ? " underrun" : " underruns")),
              ),
            ),
          ),
          m.editing ? editor() : wrap("timeline").children(Waveform(h, {
            key: "pressure",
            props: {
              ...score.waves[Number(m.accent) * 4 + Number(m.square) * 2 + Number(!m.blind && m.revised)],
              label: "Pressure reference waveform", valueText: "Bar " + bar + " of " + score.bars.length,
              progress: m.frame / score.frames, marks, grid, fill: true,
            },
            onEmit: ({ position }) => Action.Cue({ bar: Math.floor(position * score.bars.length) }),
          })),
          m.editing ? wrap("timelineInfo row").children(
            h.span.attr("class", m.pass === 1 ? "recStatus" : "").children(m.pass ? motionStatus.toUpperCase() :
              "PATCH " + two(m.editBar + 1) + "  /  " + (m.slot ? "PATTERN " + letter(m.slot) : "SCRATCH")),
            h.span.children(isVariation ? m.changed.length + " CHANGED" : m.queued ? "NEXT BAR   " + letter(m.queued) : chaining ?
              "BAR " + two(m.position + 1) + " / " + two(m.order.length) : m.slot ?
              (m.storage === "local" ? "SAVED LOCALLY" : "SESSION ONLY") : "+ TO SAVE"),
          ) : wrap("timelineInfo row").children(
            h.span.children("0:00"), h.span.attr("class", recording ? "recStatus" : "").children(takeStatus), h.span.children(time(score.frames)),
          ),
          wrap("transport").children(
            wrap("group playKeys").children(
              label("Transport"),
              wrap("keys").children(
                button("play", m.playing ? "Pause" : "Play", m.loading ? "WAIT" : m.playing ? "PAUSE" : "PLAY",
                  key("play"), m.playing, m.playing ? "pause" : "play"),
                button("stop", "Stop and rewind", "STOP", key("stop"), undefined, "stop"),
                m.editing ? button("motionRec", m.pass === 1 ? m.waiting ? "Cancel recording" : "Finish recording" : "Record the selected order",
                  m.pass === 1 ? m.waiting ? "CANCEL" : "FINISH" : "REC", motion("motionRec"), m.pass === 1,
                  m.pass === 1 ? "stop" : "record", "#ff6958")
                  : button("repeat", "Loop Pressure", "LOOP", key("repeat"), m.repeat === 1, "loop"),
                m.editing ? button("motionReplay", "Replay the last Steps recording", "REPLAY", motion("motionReplay"), m.pass === 2, "play", amber)
                  : button("pair", "Loop two bars from here", "2 BARS", key("pair"), m.repeat >= 2, "loop", amber),
              ),
            ),
            wrap("group cueKeys").children(
              label(m.editing ? "Return to score" : "Jump to bar   /   Edit"),
              wrap("keys").children(cues.map(([at, name], i) =>
                button("cue" + at, "Bar " + at + " · " + name, two(at) + "  " + name.toUpperCase(),
                  Action.Cue({ bar: at - 1 }), bar >= at && bar < (cues[i + 1]?.[0] ?? Infinity), undefined, amber)),
                button("edit", m.editing ? "Return to the Pressure score" : "Edit the current bar",
                  m.editing ? "SCORE" : "STEPS", key("edit"), m.editing, undefined, amber)),
            ),
          ),
          wrap("bank").children(knobs),
          wrap(score.fitted ? "bottom fitted" : "bottom").children(
            score.fitted ? [] : wrap("group scope").children(label("Compare"), wrap("keys").children(
              button("filter", "Compare filter revisions", "FILTER", key("filter"), !m.accent),
              button("accent", "Compare direct and sweep-linked accent", "ACCENT", key("accent"), m.accent),
            )),
            wrap("group filters").children(label(m.blind ? "Blind test" : score.fitted ? "Voice  /  TB-303 calibration" : m.accent ? "Accent to VCA" : "Filter revision"), wrap("keys").children(
              button("previous", a, a, key("A"), !m.revised),
              button("revised", b, b, key("B"), m.revised),
              score.fitted ? button("alternate", "Alternate voices at each loop", m.blind ? "AUTO X/Y" : "AUTO A/B",
                key("alternate"), !m.editing && m.repeat === 3, undefined, amber) : [],
              button("blind", m.blind ? "Reveal X and Y" : "Blind comparison", m.blind ? "REVEAL" : "BLIND", key("blind"), m.blind, undefined, amber),
            )),
            wrap("group waves").children(label("Oscillator"), wrap("keys").children(
              button("saw", "Saw", "SAW", key("saw"), !m.square),
              button("square", "Square", "SQUARE", key("square"), m.square),
            )),
          ),
          m.editing ? wrap("takes motionTools").children(
            wrap("group motion").children(label(motionStatus), wrap("keys").children(
              button("motionDemo", "Hear an eight-bar performance", "DEMO", motion("motionDemo")),
              button("motionSave", "Download the last Steps take", "SAVE", motion("motionSave")),
              button("motionOpen", "Load a Steps motion file", "OPEN", motion("motionOpen")),
              button("motionZip", "Export the saved knob performance with matched WAVs", m.exporting ? "WAIT" : "A/B ZIP", motion("motionZip")),
            )),
            wrap("group variations").children(label(isVariation ? "Variation " + two(m.seed) + "  /  " + m.changed.length + " changes" : "Pattern variation"),
              wrap("keys").children(
                button("vary", "Preview a variation of this pattern", isVariation ? "AGAIN" : "VARY", motion("vary"), isVariation, undefined, amber),
                button("keep", "Save variation to a free pad", "KEEP", motion("keep")),
                button("revert", "Restore the original pattern", "REVERT", motion("revert"), undefined, "return"),
              )),
          ) : [],
          wrap("takes").children(
            m.editing ? wrap("group files").children(
              label(m.incoming ? "Replace your bank and chain?" : "Bank  /  " +
                (m.storage === "local" ? "Local" : "Session") + "  ·  Export  /  " +
                (m.order.length > 1 ? m.order.length + " bars" : "1 bar")),
              wrap("keys").children(
                button("saveBank", m.incoming ? "Cancel import" : "Save bank to file", m.incoming ? "CANCEL" : "SAVE BANK", memory("saveBank")),
                button("openBank", m.incoming ? "Replace bank" : "Open a pattern bank", m.incoming ? "REPLACE" : "OPEN", memory("openBank"), !!m.incoming, undefined, amber),
                button("line", "Download native score", "LINE", memory("line")),
                button("bounce", "Export matched patterns at fixed panel values", m.exporting ? "WAIT" : "PATTERN ZIP", memory("bounce")),
              )) :
            wrap("group take").children(label("Knob performance"), wrap("keys").children(
              button("record", recording ? "Finish recording" : "Record from the current bar", recording ? "FINISH" : "REC",
                key("record"), recording, recording ? "stop" : "record", "#ff6958"),
              button("replay", m.length || recording ? "Replay the saved take" : "Play a 24-bar sweep demo",
                m.length || recording ? "REPLAY" : "DEMO", key("replay"), m.mode === 2 && m.playing, "play", amber),
              button("export", "Export matched WAV pair and take", m.exporting ? "WAIT" : "A/B ZIP", key("export")),
              button("load", "Load a Pressure.take.json file while stopped", "LOAD", key("load")),
            )),
            wrap("group restore").children(label("Patch memory"), wrap("keys").children(
              button("store", "Store the five knob positions", "STORE", key("store")),
              button("recall", "Recall saved patch", "RECALL", key("recall")),
              button("reset", "Return all controls to automation", "AUTO ALL", key("reset"), undefined, "return"),
            )),
          ),
          wrap("hint").children(
            m.error ? h.span.attr("role", "alert").children(m.error) :
            h.span.children(help(m, bar)),
            h.span.attr("class", "trim").children(held || m.editing || m.mode !== 0 || m.repeat >= 2 ? "FIXED TRIMS" : "−22 LUFS  /  AUTO"),
          ),
        ),
      wrap("shortcuts").children(
        [["Space", "Play / Pause"], ["A B", "Compare"], ...(score.fitted && !m.editing ? [["X", "Auto A/B"]] : []), ["1 2", "Oscillator"], ["T", "Record"], ["P", "Replay"], ...(m.editing ? [["V", "Vary"]] : []), ["R", "Auto all"]].map(
          ([k, text]) => h.span.key(k).children(h.kbd.children(k), text)),
      ),
    )
  },
})

Effect.gen(function* () {
  const send = controller(state => root.setProps(state))
  const root = yield* BrowserHost.mountEffect(App, initial, document.querySelector<HTMLElement>("#app")!,
    { onEmit: send })
  yield* Effect.never
}).pipe(Effect.scoped, Effect.runFork)
