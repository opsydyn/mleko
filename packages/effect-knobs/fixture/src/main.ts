import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Effect, Schema, Boolean as Bool } from "effect";
import { HeadlessButton, Knob, Panel, Sleeve, SleeveStatus } from "@opsydyn/effect-knobs";

// A project that is not this workspace: it has only the packed tarball and the peers.
// One drawn control and one headless one, each wired to the page's own state, and two
// sleeves: one with a picture to load and one with only a genre to draw.
const picture =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 4'%3E%3Crect width='4' height='4' fill='%230c1230'/%3E%3C/svg%3E";
const track = { name: "night signal", title: "Night Signal", artist: "Kestrel", genre: "Techno" };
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
      h.div.attr("style", "width: 96px").children(
        Sleeve(h, {
          key: "pictured",
          props: {
            label: "Pictured",
            layout: "Cover",
            status: SleeveStatus.Tagged({ tags: { ...track, picture } }),
          },
          onEmit: () => undefined,
        }),
      ),
      h.div.attr("style", "width: 240px; height: 48px").children(
        Sleeve(h, {
          key: "plain",
          props: { label: "Plain", layout: "Strip", status: SleeveStatus.Tagged({ tags: track }) },
          onEmit: () => undefined,
        }),
      ),
    ),
});

Effect.gen(function* () {
  yield* BrowserHost.mountEffect(App, {}, document.querySelector<HTMLElement>("#app")!);
  yield* Effect.never;
}).pipe(Effect.scoped, Effect.runFork);
