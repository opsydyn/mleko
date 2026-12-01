import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Result } from "effect";

import { Wheel, wheelTravel } from "./control.ts";
import { Knob, KnobEvent } from "./knob.ts";
import { toValue } from "./motion.ts";

const props = {
  label: "Zoom",
  valueText: "1.00×",
  value: 1,
  min: 0.9,
  max: 1.1,
  rest: 1,
  taper: "Linear" as const,
};
const slider = HtmlLocator.role("slider");
const pointer = (y: number, shift = false) => ({
  button: 0,
  x: 0,
  y,
  shift,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: 1,
  pointerType: "mouse" as const,
});
const changed = (position: number) => KnobEvent.Changed({ value: toValue(props, position) });
const turn = (value: string) => new RegExp(`--knob-turn:${value}(;|$)`);

it.effect("describes itself as a slider", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel());
    s.expect(slider).toHaveAttributes({
      "aria-label": "Zoom",
      "aria-valuenow": "1",
      "aria-valuemin": "0.9",
      "aria-valuemax": "1.1",
      "aria-valuetext": "1.00×",
      tabindex: "0",
    });
  }),
);

it.effect("follows a drag exactly and rests on the detent on the way back", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel());
    s.fire(slider, "pointerdown", pointer(100))
      .expect(slider)
      .toHaveAttribute("data-pressed", "")
      .fire(slider, "pointermove", pointer(50))
      .emitted(changed(0.75))
      .expect(slider)
      .toHaveAttribute("style", turn("0.75"))
      .props({ ...props, value: toValue(props, 0.75) })
      // 2 px short of the start is inside the detent, so the knob lands on it.
      .fire(slider, "pointermove", pointer(98))
      .emitted(changed(0.5))
      .props(props)
      .fire(slider, "pointerup", pointer(98))
      .expect(slider)
      .toHaveAttribute("data-pressed", false);
  }),
);

it.effect("gears down and ignores the detent while Shift is held", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel());
    s.fire(slider, "pointerdown", pointer(100))
      .fire(slider, "pointermove", pointer(84, true))
      .emitted(changed(0.51))
      .fire(slider, "pointerup", pointer(84));
  }),
);

it.effect("ignores pointer movement without a press", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel());
    s.fire(slider, "pointermove", pointer(10)).expectIgnored();
  }),
);

it.effect("springs to a keyboard change and then stops asking for frames", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel());
    s.keydown(slider, "ArrowUp")
      .emitted(changed(0.52))
      .expectDefaultPrevented()
      .props({ ...props, value: toValue(props, 0.52) });
    let frames = 0;
    // A settled knob drops its frame subscription, and `frame` throws without one.
    Result.try(() => {
      for (; frames < 120; frames++) s.frame(16);
    });
    expect(frames).toBeGreaterThan(3);
    expect(frames).toBeLessThan(60);
    s.expect(slider).toHaveAttribute("style", turn("0.52"));
    s.keydown(slider, "End").emitted(changed(1)).keydown(slider, "a").expectIgnored();
  }),
);

it.effect("jumps without animating when the user prefers reduced motion", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel());
    s.mediaQuery("(prefers-reduced-motion: reduce)", true)
      .props({ ...props, value: props.max })
      .frame(16)
      .expect(slider)
      .toHaveAttribute("style", turn("1"));
  }),
);

it.effect("returns to rest on double-click", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, { ...props, value: 1.08 });
    s.expectMount(Wheel());
    s.fire(slider, "dblclick", pointer(0)).emitted(changed(0.5));
  }),
);

it("turns a wheel notch into one keyboard step, finer with Shift, and leaves pinch-zoom alone", () => {
  const notch = { deltaX: 0, deltaY: -100, deltaMode: 0, shift: false, ctrl: false };
  expect(wheelTravel(notch)).toBeCloseTo(0.02, 9);
  expect(wheelTravel({ ...notch, deltaY: 100 })).toBeCloseTo(-0.02, 9);
  expect(wheelTravel({ ...notch, shift: true })).toBeCloseTo(0.002, 9);
  // Many platforms turn Shift and wheel into sideways scrolling.
  expect(wheelTravel({ ...notch, deltaY: 0, deltaX: -100, shift: true })).toBeCloseTo(0.002, 9);
  // Line-based wheels report a few lines per notch, not a hundred pixels.
  expect(wheelTravel({ ...notch, deltaY: -3, deltaMode: 1 })).toBeCloseTo(0.02, 2);
  expect(wheelTravel({ ...notch, ctrl: true })).toBe(0);
});

it.effect("changes the value from the scroll wheel", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel()).mounted(Wheel, 0.02).emitted(changed(0.52));
  }),
);

it.effect("states its value to assistive technology without arithmetic noise", () =>
  Effect.gen(function* () {
    // A fiftieth of 24 dB above zero is 0.4800000000000004 in floating point.
    const noisy = { ...props, min: -12, max: 12, rest: 0, value: -12 + 24 * 0.52 };
    const s = yield* HtmlScene.make(Knob, noisy);
    s.expectMount(Wheel());
    s.expect(slider).toHaveAttribute("aria-valuenow", "0.48");
  }),
);
