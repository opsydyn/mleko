// Device-free comparison of the HTML knob and three native Effect UI host APIs.
// Bundle with the isolated packages in docs/research/native-ui.md.
import assert from "node:assert/strict"
import { Cause, Effect, References, Schema } from "effect"
import { Renderer } from "effect/ui"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { HeadlessSlider, Knob, KnobEvent, markAngle, scaleMarks, toValue } from "@opsydyn/effect-knobs"
import { Gpui, GpuiHost } from "effect-gpui"
import * as Native from "@effect/ui-native/Native"
import * as NativeHost from "@effect/ui-native/NativeHost"
import * as Swift from "effect-swiftui"
import { channels } from "../player/channels.ts"

// Use the public component API. No import from the library's internal files.
const drag = ({ phase, y, shift }) => {
  if (phase === "down") return { _tag: "Pressed", at: -y }
  if (phase === "move") return { _tag: "Moved", at: -y, fine: shift }
  assert.equal(phase, "up")
  return { _tag: "Released" }
}
function adapter(host, props, view) {
  return host.component({
    name: "DialProbe", message: Knob.message,
    model: Schema.Struct({ dial: Knob.model, value: Schema.Number }),
  }).make({
    init: () => ({ dial: Knob.init(props).model, value: props.value }),
    update: ($, message) => {
      const { dial, value } = $.model
      const next = Knob.update(dial, message, { ...props, value })
      assert.equal(next.commands.length, 0) // Studio disables haptic and click feedback.
      return $.set({ dial: next.model, value: next.events[0]?.value ?? value })
    },
    view,
  })
}

// Single-leaf Fabric test double. NativeHost still builds and commits the
// tree, dispatches the hosted event and computes each prop update.
const HostedDial = Native.hostedView("AcidPalDialProbe")
function fabric() {
  let dispatch, node
  const ui = {
    createNode: (_, name, __, props, handle) => ({ name, props: { ...props }, handle }),
    cloneNodeWithNewProps: (n, diff) => ({ ...n, props: { ...n.props, ...diff } }),
    createChildSet: () => [],
    appendChildToSet: (set, child) => set.push(child),
    completeRoot: (_, children) => { node = children[0] },
    registerEventHandler: send => { dispatch = send },
  }
  const device = { ...Native.Device.defaultValue(), os: "macos" }
  const made = NativeHost.make({ ui, device, rootTag: 1 })
  return {
    ...made, read: () => node.props.dialValue,
    fire: payload => {
      assert.equal(node.name, "AcidPalDialProbe")
      dispatch(node.handle, "topHostedEvent", { name: "turn", payload })
    },
  }
}
function* native(props) {
  const ui = adapter(Native, props, (h, { value }) =>
    HostedDial(h).props({ label: props.label, dialValue: value, angle: markAngle(props, value) }).on("turn", drag))
  const { host, root: container, operations, read, fire } = fabric()
  const root = yield* Renderer.mount(ui, {}, container).pipe(
    Effect.provideService(Renderer.Renderer, { host }),
    Effect.provideService(Native.Host, operations),
  )
  return { root, read, fire }
}

function* gpui(props) {
  const ui = adapter(Gpui, props, (h, { value }) => {
    const mouse = phase => e => drag({ phase, y: e.position.y, shift: e.modifiers.shift })
    return h.div.label(props.label).on("mouse_down", mouse("down"))
      .on("mouse_move", mouse("move")).on("mouse_up", mouse("up")).children(String(value))
  })
  const tree = new GpuiHost.Mirror()
  const { root, host } = yield* GpuiHost.mount(ui, {}, { onCommit: c => tree.apply(c) })
  return {
    root, read: () => Number(tree.text()),
    fire: ({ phase, y, shift }) => host.dispatch({
      node: tree.root[0], name: "mouse_" + phase, payload: { position: { x: 0, y }, modifiers: { shift } },
    }),
  }
}

// Only replace Swift's side of the JavaScriptCore bridge. No Swift code runs.
const Dial = Swift.defineNativeView("AcidPal.DialProbe")
function* swiftui(props) {
  const ui = adapter(Swift, props, (_, { value }) =>
    Dial({ label: props.label, value, angle: markAngle(props, value) }, drag))
  const node = {}
  const root = yield* Swift.mount({
    __suRoot: {},
    __suCreate: kind => { assert.equal(kind, "custom:AcidPal.DialProbe"); return node },
    __suInsert() {}, __suRemove() {},
    __suSet: (_, key, data) => { if (key === "props") node.props = JSON.parse(data) },
    __suListen: (_, callback) => { node.send = callback },
  }, ui, {})
  return { root, read: () => node.props.value, fire: event => node.send(JSON.stringify(event)) }
}

function* compare(channel) {
  const props = { ...channel, rest: channel.min, value: channel.min, feedback: false,
    valueText: channel.min + " " + channel.unit, scale: scaleMarks(channel, 21) }
  const html = yield* HtmlScene.make(Knob, props)
  html.expectMount(Knob.view(Knob.init(props).model, props).mount)
  const slider = HtmlLocator.role("slider")
  const primary = yield* native(props)
  const hosts = [primary, yield* gpui(props), yield* swiftui(props)]
  const values = []
  for (const [phase, y, shift] of [
    ["down", 100, false], ["move", 0, false], ["move", -16, true],
    ["move", 84, false], ["move", -150, false], ["up", -150, false],
  ]) {
    const event = { phase, y, shift }
    for (const host of hosts) host.fire(event)
    yield* Effect.yieldNow
    const value = primary.read()
    for (const host of hosts) {
      assert.equal(host.read(), value)
      assert.deepEqual(host.root.model(), primary.root.model())
      assert.equal(host.root.model().value, value)
    }
    html.fire(slider, "pointer" + phase, {
      x: 0, y, shift, ctrl: false, alt: false, meta: false, pointerId: 1, pointerType: "mouse", button: 0,
    })
    if (phase === "move") {
      html.emitted(KnobEvent.Changed({ value })).props({ ...props, value })
      values.push(value)
    }
  }
  assert.equal(primary.root.model().dial.drag, null)
  assert.deepEqual(values, [0.5, 0.51, 0, 1].map(turn => toValue(channel, turn)))
  console.log(channel.label, values)
}
await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
  assert.equal(HeadlessSlider.elements.name, "html")
  for (const { elements } of [fabric().host, GpuiHost.makeHost(() => {}), Swift.makeHost({ __suRoot: {} })]) {
    const result = yield* Renderer.prerender(Knob, {
      ...channels[0], value: 40, rest: 40, valueText: "40 Hz",
    }, { elements }).pipe(Effect.provideService(References.MinimumLogLevel, "None"))
    assert.equal(result.failures.length, 1)
    const error = Cause.squash(result.failures[0].cause)
    assert.equal(error.message, `Knob renders html elements, and this host shows ${elements.join(", ")}`)
    console.log(error.message)
  }
  for (const channel of channels) yield* Effect.scoped(Effect.gen(() => compare(channel)))
  console.log("HTML and all three native host adapters matched. No native windows or audio devices opened.")
})))
