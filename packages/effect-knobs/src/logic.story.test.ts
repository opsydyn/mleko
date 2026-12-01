import { Story } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { Message as ButtonMessage, PushButton } from "./button.ts";
import { ChoiceEvent, Message as ChoiceMessage } from "./choice.ts";
import { ControlEvent, Message as ControlMessage } from "./control.ts";
import { Tick } from "./feedback.ts";
import { KillSwitch, Message as KillMessage } from "./kill.ts";
import { Knob } from "./knob.ts";
import { Message as PadMessage, Pad } from "./pad.ts";
import { Selector } from "./selector.ts";

// Each control's logic as a Story: messages in, the Model, events and Commands out,
// with no view and no runtime. `explore` then tries every order of a control's
// messages and checks a rule after each one, which a written sequence cannot.

const gain = {
  label: "Gain",
  valueText: "",
  value: 0,
  min: -12,
  max: 12,
  rest: 0,
  taper: "Linear" as const,
};

it.effect("a knob asks its owner for a value and keeps the one it was given", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(Knob, gain);
    // It animates only while it has somewhere to go, and always listens for reduced motion.
    assert.strictEqual(s.subscriptions.length, 1);
    s.send(ControlMessage.Jumped({ position: 1 })).emitted(ControlEvent.Changed({ value: 12 }));
    // The value is the owner's: until it is passed back, the knob has not moved.
    assert.strictEqual(s.model.position, 0.5);
  }),
);

it.effect("a knob clicks when a drag lands on its detent, and only with feedback on", () =>
  Effect.gen(function* () {
    const away = { ...gain, value: 6, feedback: true };
    const s = yield* Story.make(Knob, away);
    s.send(ControlMessage.Pressed({ at: 0 }))
      // Fifty pixels down a 200-pixel travel is a quarter of the range: back to rest.
      .send(ControlMessage.Moved({ at: -50, fine: false }))
      .emitted(ControlEvent.Changed({ value: 0 }))
      .expectExact(Tick)
      .resolve(Tick, undefined);
    const quiet = yield* Story.make(Knob, { ...away, feedback: false });
    quiet
      .send(ControlMessage.Pressed({ at: 0 }))
      .send(ControlMessage.Moved({ at: -50, fine: false }))
      .emitted(ControlEvent.Changed({ value: 0 }));
    assert.strictEqual(quiet.pending.length, 0);
  }),
);

it.effect("a selector clicks at each position it passes, with feedback on", () =>
  Effect.gen(function* () {
    const props = { label: "Voice", options: ["BD", "SD", "LT"], value: "BD", feedback: true };
    const s = yield* Story.make(Selector, props);
    s.send(ChoiceMessage.Stepped({ by: 1 }))
      .emitted(ChoiceEvent.Selected({ value: "SD", index: 1 }))
      .expectExact(Tick)
      .resolve(Tick, undefined)
      // Stepping back past the first position asks for nothing, and so clicks at nothing.
      .send(ChoiceMessage.Stepped({ by: -1 }));
    assert.strictEqual(s.pending.length, 0);
  }),
);

it("a kill switch is never down under a closed guard, in any order of presses", () => {
  const explored = Story.explore(
    KillSwitch,
    { label: "Kill audio" },
    {
      messages: [
        KillMessage.CoverPressed(),
        KillMessage.SwitchDown(),
        KillMessage.SwitchUp(),
        KillMessage.Dismissed(),
      ],
      invariant: (story) =>
        (story.model.armed || !story.model.pressed) &&
        // Each move reports at most one change of the kill, and it is the one that happened.
        story.emitted.every(
          (event) => event._tag !== "Killed" || event.killed === story.model.pressed,
        ),
      depth: 8,
    },
  );
  // With no frames the switch has three states: shut, open, and open with the switch down.
  assert.isTrue(explored.closed);
  assert.strictEqual(explored.states, 3);
});

it("a pad and a push button report each press once, in any order of presses", () => {
  const pad = Story.explore(
    Pad,
    { label: "Cue", status: "", color: "#f00", lit: false },
    {
      messages: [PadMessage.Struck({ velocity: 1 }), PadMessage.Lifted()],
      // A strike is reported only from a pad that was up, and a release only from one down.
      invariant: (story) =>
        story.emitted.length <= 1 &&
        story.emitted.every((event) => (event._tag === "Struck") === (story.model.down !== null)),
      depth: 6,
    },
  );
  assert.isTrue(pad.closed);
  const button = Story.explore(
    PushButton,
    { label: "Cue", legend: "CUE", ring: "#f00", lit: false },
    {
      messages: [ButtonMessage.Down(), ButtonMessage.Up()],
      invariant: (story) =>
        story.emitted.length <= 1 &&
        story.emitted.every((event) => (event._tag === "Pressed") === story.model),
      depth: 6,
    },
  );
  assert.isTrue(button.closed);
  assert.strictEqual(button.states, 2);
});
