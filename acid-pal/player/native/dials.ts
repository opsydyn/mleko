// One JavaScriptCore context for the panel and one Effect Knobs model per
// physical dial. Only a user gesture can emit an edit to the Rust session.
import "fast-text-encoding"
import { dialCommand } from "../studio-session.ts"
import { deck } from "./deck.ts"
import * as Native from "@effect/ui-native/Native"
import { Schema } from "effect"
import { Knob, KnobEvent, PushButton, cells, markAngle } from "@opsydyn/effect-knobs"
import { channels } from "../channels.ts"
import { dialProps, displayNumber } from "../voice-scale.ts"

const scales = channels.map((range, i) => {
  const scale = dialProps(i, range.min).scale
  return {
    label: range.label, unit: range.unit, min: range.min, max: range.max,
    marks: scale.map(m => markAngle(range, m.value)),
    legends: scale.flatMap(m => m.label === undefined ? [] : [m.label]),
  }
})

const Input = Schema.Struct({
  index: Schema.Number, value: Schema.Number, held: Schema.Boolean, epoch: Schema.Number,
})
const Face = Native.hostedView<typeof scales[number] & {
  value: number, held: boolean, angle: number, digits: readonly string[], valueText: string
}>("AcidPalDial")

const Dial = Native.component({
  name: "VoiceDial", props: Input, model: Knob.model, message: Knob.message, events: KnobEvent,
}).make({
  init: ({ props: p }) => Knob.init(dialProps(p.index, p.value)).model,
  update: ($, message) => {
    const next = Knob.update($.model, message, dialProps($.props.index, $.props.value))
    return $.set(next.model).emit(...next.events)
  },
  view: h => {
    const { index, value, held } = h.props
    const digits = cells(String(displayNumber(index, value)), 4)
    return Face(h).props({
      ...scales[index], value, held, angle: markAngle(channels[index], value),
      valueText: dialProps(index, value).valueText,
      digits: digits.map(c => c.kind === "Digit" ? c.lit : ""),
    })
  },
})

const models: Array<{ epoch: number, model: typeof Knob.model.Type } | undefined> = []
const decode = Schema.decodeUnknownSync(Knob.message)

export function render(json: string): string {
  const data = JSON.parse(json)
  if (data.studio) return JSON.stringify(deck(data))
  const input: typeof Input.Type & { gesture?: unknown } = data
  const { index, epoch } = input
  if (!Number.isInteger(index) || !channels[index]) throw Error("Unknown voice control")
  const previous = models[index]
  let model = previous?.epoch === epoch ? previous.model : Dial.init(input).model
  let edit: ReturnType<typeof dialCommand>
  if (input.gesture === "hold") {
    const pressed = PushButton.update(false, { _tag: "Down" }, {
      label: "Toggle hold for " + channels[index].label, legend: input.held ? "HOLD" : "AUTO",
      ring: input.held ? "#ffac52" : "#c1f959", lit: input.held,
    })
    if (pressed.events[0]?._tag === "Pressed") {
      edit = dialCommand(epoch, { _tag: "Hold", index }, input.value, input.held)
    }
  } else if (input.gesture) {
    const next = Dial.update(model, decode(input.gesture), input)
    model = next.model
    if (next.events[0]) {
      edit = dialCommand(epoch, { _tag: "Turn", index, value: next.events[0].value }, input.value, input.held)
    }
  }
  models[index] = { epoch, model }
  const node = Dial.view(model, input)
  if (node._tag !== "Element" || node.tag !== "hosted:AcidPalDial") throw Error("Missing dial view")
  return JSON.stringify({ ...node.props, edit })
}

export { arrangement } from './arrangement.ts'
