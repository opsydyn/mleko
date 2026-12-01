import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Fiber, Schema } from "effect";
import { Knob, materialAttribute, type Material, type Taper } from "effect-knobs";

const controls = {
  zoom: {
    label: "Zoom",
    min: 0.94,
    max: 1.06,
    rest: 1,
    taper: "Linear",
    material: "Matte",
    text: (value: number) => value.toFixed(3) + "×",
  },
  filter: {
    label: "Filter",
    min: 20,
    max: 20000,
    rest: 20000,
    taper: "Log",
    material: "Aluminium",
    text: (value: number) =>
      value < 1000 ? value.toFixed(0) + " Hz" : (value / 1000).toFixed(1) + " kHz",
  },
  gain: {
    label: "Gain",
    min: -12,
    max: 12,
    rest: 0,
    taper: "Linear",
    material: "Signal",
    text: (value: number) => (value > 0 ? "+" : "") + value.toFixed(1) + " dB",
  },
} as const satisfies Record<
  string,
  {
    label: string;
    min: number;
    max: number;
    rest: number;
    taper: Taper;
    material: Material;
    text: (value: number) => string;
  }
>;
type Id = keyof typeof controls;
const ids = Object.keys(controls) as Id[];

const page = Style.make({
  minHeight: "100dvh",
  margin: "0",
  display: "grid",
  placeContent: "center",
  gap: "40px",
  gridAutoFlow: "column",
  background: "radial-gradient(circle at 50% 0%, #26282c, #101113 70%)",
  color: "#b9b9b0",
  fontFamily: "ui-monospace, monospace",
  fontSize: "12px",
});
const strip = Style.make({ display: "grid", justifyItems: "center", gap: "14px", width: "132px" });
const readout = Style.make({ fontVariantNumeric: "tabular-nums", color: "#e8e5dd" });
const legend = Style.make({ textTransform: "uppercase", letterSpacing: "0.12em" });

const Message = UiSchema.TaggedEnum({
  Turned: { id: Schema.Literals(ids), value: Schema.Number },
});
const Gallery = Html.component({
  name: "Gallery",
  message: Message,
  model: Schema.Struct({ zoom: Schema.Number, filter: Schema.Number, gain: Schema.Number }),
}).make({
  init: () => ({ zoom: 1, filter: 20000, gain: 0 }),
  update: { Turned: ($, { id, value }) => $.evolve({ [id]: value }) },
  view: (h, model) =>
    h.main.pipe(css(page)).children(
      ids.map((id) => {
        const { text, material, ...range } = controls[id];
        const valueText = text(model[id]);
        return h.div
          .key(id)
          .attr(materialAttribute, material)
          .pipe(css(strip))
          .children(
            h.span.pipe(css(legend)).children(range.label),
            Knob(h, {
              key: id,
              props: { ...range, value: model[id], valueText },
              onEmit: ({ value }) => Message.Turned({ id, value }),
            }),
            h.output.pipe(css(readout)).children(valueText),
          );
      }),
    ),
});

document.body.style.margin = "0";
const fiber = Effect.runFork(
  Effect.scoped(
    Effect.gen(function* () {
      yield* BrowserHost.mountEffect(Gallery, {}, document.querySelector("#gallery")!);
      yield* Effect.never;
    }),
  ),
);
if (import.meta.hot) import.meta.hot.dispose(() => Effect.runFork(Fiber.interrupt(fiber)));
