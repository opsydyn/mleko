import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Schema } from "effect";
import { HeadlessJogWheel, HeadlessPad, HeadlessSlider } from "effect-knobs";

// The same three controls, drawn flat. Nothing here comes from the library's skins: the
// behaviour is the library's, and every line of markup and style below is the page's.

const travel = 240;
const at = Var.number("byo-at");
const from = Var.number("byo-from");
const to = Var.number("byo-to");
const angle = Var.number("byo-angle");
const flash = Var.number("byo-flash");

const ink = "#e8e5dd";
const accent = "#c6f24e";
const focus = Style.when(When.focusVisible, {
  outline: `2px solid ${accent}`,
  outlineOffset: "4px",
});

const page = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "48px",
  padding: "40px",
  border: "1px solid #34363b",
  borderRadius: "4px",
  background: "#0e0f11",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: "11px",
  color: "#8d8f8a",
});
const cell = Style.make({ display: "grid", justifyItems: "start", gap: "14px" });

const bar = Style.make({
  position: "relative",
  width: `${travel}px`,
  height: "28px",
  touchAction: "none",
  userSelect: "none",
  cursor: "ew-resize",
  outline: "none",
}).pipe(focus);
const rule = Style.make({
  position: "absolute",
  left: "0",
  right: "0",
  top: "50%",
  height: "1px",
  background: "#4a4d53",
  pointerEvents: "none",
});
const run = Style.make({
  position: "absolute",
  top: "50%",
  height: "3px",
  marginTop: "-1px",
  left: `calc(${from} * 100%)`,
  width: `calc((${to} - ${from}) * 100%)`,
  background: accent,
  pointerEvents: "none",
});
const thumb = Style.make({
  position: "absolute",
  top: "2px",
  bottom: "2px",
  width: "2px",
  marginLeft: "-1px",
  left: `calc(${at} * 100%)`,
  background: ink,
  pointerEvents: "none",
}).pipe(Style.when(When.data("pressed"), { background: accent, width: "4px", marginLeft: "-2px" }));

const ring = Style.make({
  position: "relative",
  width: "120px",
  height: "120px",
  borderRadius: "50%",
  border: "1px solid #4a4d53",
  touchAction: "none",
  userSelect: "none",
  cursor: "grab",
  outline: "none",
}).pipe(focus, Style.when(When.data("pressed"), { borderColor: accent, cursor: "grabbing" }));
const hand = Style.make({
  position: "absolute",
  left: "50%",
  top: "0",
  width: "2px",
  height: "50%",
  marginLeft: "-1px",
  background: ink,
  transformOrigin: "50% 100%",
  transform: `rotate(calc(${angle} * 1turn))`,
  pointerEvents: "none",
});

const key = Style.make({
  position: "relative",
  display: "grid",
  placeItems: "center",
  width: "120px",
  height: "120px",
  border: `1px solid ${ink}`,
  color: ink,
  letterSpacing: "0.14em",
  touchAction: "none",
  userSelect: "none",
  cursor: "pointer",
  outline: "none",
}).pipe(focus, Style.when(When.data("pressed"), { background: ink, color: "#0e0f11" }));
const strike = Style.make({
  position: "absolute",
  inset: "0",
  background: accent,
  opacity: `calc(${flash} * 0.8)`,
  pointerEvents: "none",
});

const Message = UiSchema.TaggedEnum({
  Slid: { value: Schema.Number },
  Turned: { turns: Schema.Number },
  Struck: { velocity: Schema.Number },
});

const Headless = Html.component({
  name: "HeadlessStage",
  message: Message,
  model: Schema.Struct({ value: Schema.Number, turns: Schema.Number, hits: Schema.Number }),
}).make({
  init: () => ({ value: 0.25, turns: 0, hits: 0 }),
  update: {
    Slid: ($, { value }) => $.evolve({ value }),
    Turned: ($, { turns }) => $.evolve({ turns: $.model.turns + turns }),
    Struck: ($) => $.evolve({ hits: $.model.hits + 1 }),
  },
  view: (h, model) =>
    h.div.pipe(css(page)).children(
      h.div.pipe(css(cell)).children(
        HeadlessSlider(h, {
          props: {
            label: "Balance",
            valueText: model.value.toFixed(2),
            value: model.value,
            min: -1,
            max: 1,
            rest: 0,
            taper: "Linear",
            orientation: "Horizontal",
            travel,
          },
          onEmit: ({ value }) => Message.Slid({ value }),
          view: (headlessSlider) =>
            headlessSlider
              .root(h.div)
              .pipe(
                css(
                  bar,
                  Var.bind(at, headlessSlider.position),
                  Var.bind(from, headlessSlider.from),
                  Var.bind(to, headlessSlider.to),
                ),
              )
              .children(
                h.div.pipe(css(rule)),
                h.div.pipe(css(run)),
                h.div
                  .attr("data-pressed", headlessSlider.pressed ? "" : undefined)
                  .pipe(css(thumb)),
              ),
        }),
        h.span(`HeadlessSlider  ${model.value >= 0 ? "+" : ""}${model.value.toFixed(2)}`),
      ),
      h.div.pipe(css(cell)).children(
        HeadlessJogWheel(h, {
          props: { label: "Scrub", valueText: `${model.turns.toFixed(2)} turns` },
          onEmit: (event) =>
            event._tag === "Turned" ? Message.Turned({ turns: event.turns }) : undefined,
          view: (headlessJogWheel) =>
            headlessJogWheel
              .root(h.div)
              .pipe(css(ring, Var.bind(angle, Math.round(headlessJogWheel.angle * 1000) / 1000)))
              .children(h.div.pipe(css(hand))),
        }),
        h.span(`HeadlessJogWheel  ${model.turns.toFixed(2)} turns`),
      ),
      h.div.pipe(css(cell)).children(
        HeadlessPad(h, {
          props: { label: "Cue", status: "" },
          onEmit: (event) =>
            event._tag === "Struck" ? Message.Struck({ velocity: event.velocity }) : undefined,
          view: (headlessPad) =>
            headlessPad
              .root(h.div)
              .pipe(css(key, Var.bind(flash, Math.round(headlessPad.flash * 100) / 100)))
              .children(h.div.pipe(css(strike)), "CUE"),
        }),
        h.span(`HeadlessPad  ${model.hits} hits`),
      ),
    ),
});

export function mountHeadless() {
  const element = document.querySelector<HTMLElement>("[data-headless]");
  if (!element) return;
  Effect.runFork(
    Effect.scoped(
      Effect.gen(function* () {
        yield* BrowserHost.mountEffect(Headless, {}, element);
        yield* Effect.never;
      }),
    ),
  );
}
