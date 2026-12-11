import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { expect, it, vi } from "@effect/vitest";
import { Effect, Match } from "effect";

import { init, Message, step, Wheel, type ControlProps } from "./control.ts";
import { Nudge, nudge, Tick, tick } from "./feedback.ts";
import { Knob, KnobEvent } from "./knob.ts";
import { toValue } from "./motion.ts";

const props: ControlProps = {
  label: "Gain",
  valueText: "0.0 dB",
  value: 6,
  min: -12,
  max: 12,
  rest: 0,
  taper: "Linear",
};
// The knob's full travel is 200 px, and it starts three quarters of the way up.
const gearing = 200;
const drag = (...heights: ReadonlyArray<number | { at: number; fine: true }>) => {
  let model = step(init(props), props, Message.Pressed({ at: 0 }), gearing).model;
  let current = props;
  const landings: boolean[] = [];
  for (const height of heights) {
    const move = Match.value(height).pipe(
      Match.when(Match.number, (at) => Message.Moved({ at, fine: false })),
      Match.orElse((fine) => Message.Moved(fine)),
    );
    const next = step(model, current, move, gearing);
    model = next.model;
    // The caller accepts each request, as a controlled value's owner does.
    current = { ...current, value: next.request ?? current.value };
    landings.push(next.landed === true);
  }
  return landings;
};

it("lands once when a drag reaches the detent, not again while it rests there", () => {
  // 50 px down is the detent; the next two moves stay inside its width.
  expect(drag(-20, -50, -51, -49)).toEqual([false, true, false, false]);
});

it("lands again after leaving the detent and coming back", () => {
  expect(drag(-50, -90, -50)).toEqual([true, false, true]);
});

it("does not land during a fine drag, which passes straight through the detent", () => {
  expect(drag({ at: -400, fine: true })).toEqual([false]);
});

it("does not land when a drag starts on the detent and has not left it", () => {
  const resting = { ...props, value: 0 };
  const pressed = step(init(resting), resting, Message.Pressed({ at: 0 }), gearing).model;
  expect(step(pressed, resting, Message.Moved({ at: 1, fine: false }), gearing).landed).toBe(
    undefined,
  );
});

it("makes no sound and no fuss where there is no audio or vibration", () => {
  expect(() => tick()).not.toThrow();
});

const slider = HtmlLocator.role("slider");
const pointer = (y: number) => ({
  button: 0,
  x: 0,
  y,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: 1,
  pointerType: "mouse" as const,
});
const onDetent = KnobEvent.Changed({ value: toValue(props, 0.5) });

it.effect("ticks on the detent when feedback is asked for", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, { ...props, feedback: true });
    s.expectMount(Wheel())
      .fire(slider, "pointerdown", pointer(100))
      .fire(slider, "pointermove", pointer(150))
      .emitted(onDetent)
      .resolve(Tick, undefined)
      .fire(slider, "pointerup", pointer(150));
  }),
);

it.effect("only nudges on the detent when its feedback is the nudge alone", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, { ...props, feedback: "Nudge" });
    s.expectMount(Wheel())
      .fire(slider, "pointerdown", pointer(100))
      .fire(slider, "pointermove", pointer(150))
      .emitted(onDetent)
      // The nudge, and no click with it.
      .resolve(Nudge, undefined)
      .expectNone()
      .fire(slider, "pointerup", pointer(150));
  }),
);

it("a nudge vibrates briefly and makes no sound", () => {
  const buzzes: Array<unknown> = [];
  let sounds = 0;
  vi.stubGlobal("navigator", { vibrate: (pattern: unknown) => buzzes.push(pattern) });
  vi.stubGlobal(
    "AudioContext",
    class {
      constructor() {
        sounds += 1;
      }
    },
  );
  nudge();
  expect(buzzes).toEqual([8]);
  expect(sounds).toBe(0);
  // Where the device cannot vibrate, or there is no device at all, it does nothing.
  vi.stubGlobal("navigator", {});
  expect(() => nudge()).not.toThrow();
  vi.stubGlobal("navigator", undefined);
  expect(() => nudge()).not.toThrow();
  vi.unstubAllGlobals();
});

it.effect("stays silent unless feedback is asked for", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel())
      .fire(slider, "pointerdown", pointer(100))
      .fire(slider, "pointermove", pointer(150))
      .emitted(onDetent)
      .expectNone()
      .fire(slider, "pointerup", pointer(150));
  }),
);
