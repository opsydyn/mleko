import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import {
  HtmlLocator,
  HtmlPlay,
  TestAnimationFrames,
  TestMediaQueries,
} from "@effect/ui/html/testing";
import { TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";

import { autoCloseMs, KillSwitch } from "./kill.ts";
import { Knob } from "./knob.ts";
import { holdMs, Pad } from "./pad.ts";

// The controls running for real inside a parent that owns their values: the runtime,
// the animation-frame and media-query subscriptions, and the events going up and the
// props coming back down. A Story or a Scene covers one control; these cover the loop.

const Message = UiSchema.TaggedEnum({
  Turned: { value: Schema.Number },
  Struck: {},
  Cleared: {},
  Armed: { armed: Schema.Boolean },
  Killed: { killed: Schema.Boolean },
});

const Strip = Html.component({
  name: "Strip",
  message: Message,
  model: Schema.Struct({
    gain: Schema.Number,
    cue: Schema.Boolean,
    armed: Schema.Boolean,
    killed: Schema.Boolean,
  }),
}).make({
  init: () => ({ gain: 0, cue: false, armed: false, killed: false }),
  update: {
    Turned: ($, { value }) => $.evolve({ gain: value }),
    // A strike sets the cue and holding the pad clears it.
    Struck: ($) => $.evolve({ cue: true }),
    Cleared: ($) => $.evolve({ cue: false }),
    Armed: ($, { armed }) => $.evolve({ armed }),
    Killed: ($, { killed }) => $.evolve({ killed }),
  },
  view: (h, model) =>
    h.div.children(
      Knob(h, {
        props: {
          label: "Gain",
          valueText: `${model.gain.toFixed(2)} dB`,
          value: model.gain,
          min: -12,
          max: 12,
          rest: 0,
          taper: "Linear",
        },
        onEmit: ({ value }) => Message.Turned({ value }),
      }),
      Pad(h, {
        props: { label: "Cue", status: String(model.cue), color: "#ff4d4d", lit: model.cue },
        onEmit: {
          Struck: () => Message.Struck(),
          Held: () => Message.Cleared(),
          Released: () => undefined,
        },
      }),
      KillSwitch(h, {
        props: { label: "Kill audio", latching: true, killed: model.killed },
        onEmit: {
          Armed: ({ armed }) => Message.Armed({ armed }),
          Killed: ({ killed }) => Message.Killed({ killed }),
        },
      }),
      h.output.children(`armed ${model.armed}, killed ${model.killed}`),
    ),
});

const gain = HtmlLocator.role("slider", { name: "Gain" });
const guard = HtmlLocator.role("button", { name: "Kill audio guard" });
const killSwitch = HtmlLocator.role("button", { name: "Kill audio", hidden: true });
const frames = (milliseconds: number) =>
  Effect.forEach(
    Array.from({ length: Math.ceil(milliseconds / 50) }, () => 50),
    (delta) => TestAnimationFrames.fire(delta),
    { discard: true },
  );

it.layer(Layer.mergeAll(TestHost.layer(), TestAnimationFrames.layer, TestMediaQueries.layer), {
  buildPerTest: true,
})("controls inside a parent that owns their values", (it) => {
  it.effect("a knob shows the value its owner passes back, and settles on it", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Strip, {});
      yield* play.keydown(gain, "ArrowUp");
      // A fiftieth of a 24 dB range, accepted by the owner and passed back as props.
      yield* play.expect(gain).toHaveAttributes({
        "aria-valuenow": "0.48",
        "aria-valuetext": "0.48 dB",
      });
      yield* play.keydown(gain, "End");
      yield* play.expect(gain).toHaveAttribute("aria-valuenow", "12");
      // The knob springs to the new value over frames, and comes to rest at full travel.
      yield* frames(1500);
      yield* play.expect(gain).toHaveStyle({ "--knob-turn": "1" });
    }),
  );

  it.effect("holding a pad clears the cue that striking it set", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Strip, {});
      const pad = (cue: boolean) => HtmlLocator.role("button", { name: `Cue, ${cue}` });
      yield* play.keydown(pad(false), " ");
      yield* play.expect(pad(true)).toHaveAttribute("data-lit", "");
      yield* frames(holdMs + 100);
      yield* play.expect(pad(false)).toHaveAttribute("data-lit", false);
    }),
  );

  it.effect(
    "a thrown latch holds its guard open until it is reset, then the guard closes itself",
    () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Strip, {});
        const said = HtmlLocator.role("status");
        yield* play.click(guard);
        yield* play.keydown(killSwitch, "Enter");
        yield* frames(autoCloseMs * 2);
        yield* play.expect(killSwitch).toHaveAttributes({ "aria-pressed": "true", inert: false });
        yield* play.expect(said).toHaveText("armed true, killed true");
        // A second press resets the latch, and the guard is then free to close.
        yield* play.fire(killSwitch, "keyup", { key: "Enter" });
        yield* play.keydown(killSwitch, "Enter");
        yield* play.fire(killSwitch, "keyup", { key: "Enter" });
        yield* frames(autoCloseMs + 200);
        yield* play.expect(guard).toHaveAttribute("aria-expanded", "false");
        yield* play.expect(said).toHaveText("armed false, killed false");
      }),
  );
});
