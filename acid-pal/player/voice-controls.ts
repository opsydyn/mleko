import type { Html } from "effect/ui/html"
import { Knob, PushButton, type IconName } from "@opsydyn/effect-knobs"
import { dialProps, displayNumber } from "./voice-scale.ts"
import { channels } from "./channels.ts"

const green = "#c1f959"
const amber = "#ffac52"

export function voiceButton<A>(h: Html.H<A>) {
  const wrap = (cls: string) => h.div.attr("class", cls)
  return (key: string, legend: string, action: A, on?: boolean,
                  disabled = false, icon?: IconName, hint = legend, ring = green,
                  options: { shortcut?: string; discloses?: { panel: string; open: boolean }
                    label?: string; command?: boolean } = {}) =>
    wrap("key " + key).key(key)
      // WebKit accessibility presses can send a click without a physical
      // down/up pair. Effect UI identifies these by an empty pointer type.
      // Physical presses and key repeats stay with the Effect Knobs model.
      .on("click", ({ pointerType }) => !disabled && pointerType === "" ? action : undefined)
      .children(PushButton(h, {
      key, props: { label: options.label ?? hint, legend, hint, shape: "Key", disabled, lit: !!on, ring,
        ...(options.shortcut ? { shortcut: options.shortcut } : {}),
        ...(options.discloses ? { discloses: options.discloses } : {}),
        ...(on === undefined || options.command || options.discloses ? {} : { on }), ...(icon ? { icon } : {}), ink: on ? ring : "#e1e3de" },
      onEmit: ({ _tag }) => _tag === "Pressed" ? action : undefined,
    }))
}

// Both hosts use the same controls, ranges, display units and automation hand-back.
export function voiceControls<A>(
  h: Html.H<A>,
  m: { held: readonly (number | null)[], values: readonly number[], epoch?: number },
  turn: (index: number, value: number) => A,
  hold: (index: number) => A,
) {
  const wrap = (cls: string) => h.div.attr("class", cls)
  const button = voiceButton(h)
  const knobs = channels.map(({label: name, unit}, index) => {
    const held = m.held[index] !== null
    const value = m.held[index] ?? m.values[index]
    const digits = displayNumber(index, value)
    // Dispose the old pointer capture and Knob model on a score or replay switch.
    const identity = m.epoch === undefined ? name : name + "/" + m.epoch
    return wrap(held ? "channel manual" : "channel").key(identity).children(
      h.div.attr("class","name").children(name),
      wrap("dial").children(Knob(h, {
        key: identity, props: dialProps(index, value),
        onEmit: ({ value }) => turn(index, value),
      })),
      h.output.attr("class", "value").children(String(digits), h.span.children(unit)),
      button("mode", held ? "HOLD" : "AUTO", hold(index), held, false, undefined,
        (held ? "Restore score for " : "Hold ") + name, held ? amber : green),
    )
  })
  return { button, knobs }
}
