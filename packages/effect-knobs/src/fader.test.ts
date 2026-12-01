import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { ControlEvent, Wheel } from "./control.ts";
import { capLength, Fader } from "./fader.ts";
import { toValue } from "./motion.ts";

// A 200 px run for the cap, so 50 px of pointer travel is a quarter of the range.
const props = {
  label: "Channel A",
  valueText: "0.0 dB",
  value: 0,
  min: -60,
  max: 12,
  rest: 0,
  taper: "Linear" as const,
  orientation: "Vertical" as const,
  length: 200 + capLength,
};
const rest = (0 - props.min) / (props.max - props.min);
const slider = HtmlLocator.role("slider");
const pointer = (x: number, y: number, shift = false) => ({
  button: 0,
  x,
  y,
  shift,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: 1,
  pointerType: "mouse" as const,
});
const changed = (position: number) => ControlEvent.Changed({ value: toValue(props, position) });

it.effect("describes its orientation and range as a slider", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Fader, props);
    s.expectMount(Wheel());
    s.expect(slider).toHaveAttributes({
      "aria-label": "Channel A",
      "aria-orientation": "vertical",
      "aria-valuenow": "0",
      "aria-valuemin": "-60",
      "aria-valuemax": "12",
      "aria-valuetext": "0.0 dB",
    });
    const crossfader = yield* HtmlScene.make(Fader, { ...props, orientation: "Horizontal" });
    crossfader.expectMount(Wheel());
    crossfader.expect(slider).toHaveAttribute("aria-orientation", "horizontal");
  }),
);

it.effect("moves a vertical cap one-to-one with the pointer", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Fader, props);
    s.expectMount(Wheel());
    s.fire(slider, "pointerdown", pointer(0, 300))
      .fire(slider, "pointermove", pointer(0, 350))
      .emitted(changed(rest - 0.25))
      .props({ ...props, value: toValue(props, rest - 0.25) })
      // Sideways movement is not travel on a vertical fader, so nothing is requested.
      .fire(slider, "pointermove", pointer(80, 350))
      .fire(slider, "pointerup", pointer(80, 350));
  }),
);

it.effect("moves a horizontal cap with x and ignores y", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Fader, { ...props, orientation: "Horizontal" });
    s.expectMount(Wheel());
    s.fire(slider, "pointerdown", pointer(100, 0))
      .fire(slider, "pointermove", pointer(120, 90))
      .emitted(changed(rest + 0.1))
      .fire(slider, "pointerup", pointer(120, 90));
  }),
);

it.effect("stops at the end of its run and comes straight back", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Fader, props);
    s.expectMount(Wheel());
    s.fire(slider, "pointerdown", pointer(0, 300))
      .fire(slider, "pointermove", pointer(0, -700))
      .emitted(changed(1))
      .props({ ...props, value: props.max })
      .fire(slider, "pointermove", pointer(0, -650))
      .emitted(changed(0.75))
      .fire(slider, "pointerup", pointer(0, -650));
  }),
);

it.effect("steps from the keyboard and returns to rest on double-click", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Fader, { ...props, value: props.min });
    s.expectMount(Wheel());
    s.keydown(slider, "ArrowUp")
      .emitted(changed(0.02))
      .fire(slider, "dblclick", pointer(0, 0))
      .emitted(changed(rest));
  }),
);

it("rejects a fader too short to carry its cap", () => {
  expect(() =>
    HtmlScene.make(Fader, { ...props, length: capLength }).pipe(Effect.scoped, Effect.runSync),
  ).toThrow("longer than its cap");
});
