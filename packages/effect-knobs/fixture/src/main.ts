import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Effect, Schema, Boolean as Bool } from "effect";
import { HeadlessButton, Knob, Panel } from "@opsydyn/effect-knobs";

// A project that is not this workspace: it has only the packed tarball and the peers.
// One drawn control and one headless one, each wired to the page's own state.
const Message = UiSchema.TaggedEnum({
  Turned: { value: Schema.Number },
  Pushed: { down: Schema.Boolean },
});

const App = Html.component({
  name: "Fixture",
  message: Message,
  model: Schema.Struct({ gain: Schema.Number, down: Schema.Boolean }),
}).make({
  init: () => ({ gain: 0, down: false }),
  update: {
    Turned: ($, { value }) => $.evolve({ gain: value }),
    Pushed: ($, { down }) => $.evolve({ down }),
  },
  view: (h, model) =>
    Panel(h, { label: "Fixture" }).children(
      h.div.attr("style", "width: 96px").children(
        Knob(h, {
          props: {
            label: "Gain",
            valueText: `${model.gain.toFixed(1)} dB`,
            value: model.gain,
            min: -12,
            max: 12,
            rest: 0,
            taper: "Linear",
          },
          onEmit: ({ value }) => Message.Turned({ value }),
        }),
      ),
      HeadlessButton(h, {
        props: { label: "Cue" },
        onEmit: ({ _tag }) => Message.Pushed({ down: _tag === "Pressed" }),
        view: (headlessButton) =>
          headlessButton
            .root(h.button)
            .children(Bool.match(model.down, { onTrue: () => "down", onFalse: () => "up" })),
      }),
      h.output.attr("id", "gain").children(model.gain.toFixed(1)),
    ),
});

Effect.gen(function* () {
  yield* BrowserHost.mountEffect(App, {}, document.querySelector<HTMLElement>("#app")!);
  yield* Effect.never;
}).pipe(Effect.scoped, Effect.runFork);
