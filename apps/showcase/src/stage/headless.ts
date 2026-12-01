import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema, Boolean as Bool } from "effect";
import {
  HeadlessButton,
  HeadlessChoice,
  HeadlessJogWheel,
  HeadlessKillSwitch,
  HeadlessPad,
  HeadlessSlider,
  HeadlessStepRow,
} from "@opsydyn/effect-knobs";

import { present, replaced, sign, within } from "./decide";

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

const lift = Var.number("byo-lift");
const place = Var.number("byo-place");
const pressed = When.data("pressed");
const plain = Style.make({
  appearance: "none",
  margin: "0",
  padding: "0",
  border: `1px solid ${ink}`,
  borderRadius: "0",
  background: "transparent",
  color: ink,
  font: "inherit",
  letterSpacing: "0.14em",
  cursor: "pointer",
  touchAction: "none",
  userSelect: "none",
  outline: "none",
}).pipe(focus);

const modes = ["OFF", "CUE", "MIX"];
const pitch = 56;
const choiceBar = Style.make({
  position: "relative",
  display: "flex",
  width: `${pitch * modes.length}px`,
  height: "32px",
  borderBottom: "1px solid #4a4d53",
  touchAction: "none",
  userSelect: "none",
  cursor: "ew-resize",
  outline: "none",
}).pipe(focus);
const choiceName = Style.make({
  flex: "1",
  display: "grid",
  placeItems: "center",
  letterSpacing: "0.14em",
  cursor: "pointer",
}).pipe(Style.when(pressed, { color: ink }));
const choiceMark = Style.make({
  position: "absolute",
  bottom: "-2px",
  height: "3px",
  width: `${pitch}px`,
  left: `calc(${place} * ${pitch}px)`,
  background: accent,
  pointerEvents: "none",
});

const push = plain.pipe(
  Style.merge(Style.make({ width: "120px", height: "44px" })),
  Style.when(pressed, { background: accent, borderColor: accent, color: "#0e0f11" }),
);

const stepsRow = Style.make({ display: "flex", gap: "4px" });
const stepKey = plain.pipe(
  Style.merge(Style.make({ width: "22px", height: "44px", borderColor: "#4a4d53" })),
  Style.when(When.pressed, { background: ink, borderColor: ink }),
);

const killBox = Style.make({
  position: "relative",
  width: "120px",
  height: "76px",
  overflow: "hidden",
  border: "1px solid #4a4d53",
});
const killButton = plain.pipe(
  Style.merge(
    Style.make({ position: "absolute", inset: "0", width: "100%", border: "0", color: "#ff5a4f" }),
  ),
  Style.when(pressed, { background: "#ff5a4f", color: "#0e0f11" }),
);
// The guard is a shutter: it slides up out of the way as it opens.
const killGuard = plain.pipe(
  Style.merge(
    Style.make({
      position: "absolute",
      left: "0",
      right: "0",
      top: "0",
      height: "100%",
      border: "0",
      borderBottom: `1px solid ${ink}`,
      background: "#1e2023",
      transform: `translateY(calc(${lift} * -78%))`,
    }),
  ),
);

// One of two words for a state that is on or off.
const word = (on: boolean, yes: string, no: string) =>
  Bool.match(on, { onTrue: () => yes, onFalse: () => no });

const Message = UiSchema.TaggedEnum({
  Chose: { mode: Schema.String },
  Pushed: { down: Schema.Boolean },
  Stepped: { index: Schema.Number, on: Schema.Boolean },
  Killed: { killed: Schema.Boolean },
  Slid: { value: Schema.Number },
  Turned: { turns: Schema.Number },
  Struck: { velocity: Schema.Number },
});

const Headless = Html.component({
  name: "HeadlessStage",
  message: Message,
  model: Schema.Struct({
    value: Schema.Number,
    turns: Schema.Number,
    hits: Schema.Number,
    mode: Schema.String,
    down: Schema.Boolean,
    steps: Schema.Array(Schema.Boolean),
    killed: Schema.Boolean,
  }),
}).make({
  init: () => ({
    value: 0.25,
    turns: 0,
    hits: 0,
    mode: "CUE",
    down: false,
    steps: [true, false, false, false, true, false, true, false],
    killed: false,
  }),
  update: {
    Slid: ($, { value }) => $.evolve({ value }),
    Turned: ($, { turns }) => $.evolve({ turns: $.model.turns + turns }),
    Struck: ($) => $.evolve({ hits: $.model.hits + 1 }),
    Chose: ($, { mode }) => $.evolve({ mode }),
    Pushed: ($, { down }) => $.evolve({ down }),
    Stepped: ($, { index, on }) => $.evolve({ steps: replaced($.model.steps, index, on) }),
    Killed: ($, { killed }) => $.evolve({ killed }),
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
                h.div.attr("data-pressed", present(headlessSlider.pressed)).pipe(css(thumb)),
              ),
        }),
        h.span(`HeadlessSlider  ${sign(model.value)}${model.value.toFixed(2)}`),
      ),
      h.div.pipe(css(cell)).children(
        HeadlessJogWheel(h, {
          props: { label: "Scrub", valueText: `${model.turns.toFixed(2)} turns` },
          onEmit: {
            Turned: ({ turns }) => Message.Turned({ turns }),
            Held: () => undefined,
          },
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
          onEmit: {
            Struck: ({ velocity }) => Message.Struck({ velocity }),
            Held: () => undefined,
            Released: () => undefined,
          },
          view: (headlessPad) =>
            headlessPad
              .root(h.div)
              .pipe(css(key, Var.bind(flash, Math.round(headlessPad.flash * 100) / 100)))
              .children(h.div.pipe(css(strike)), "CUE"),
        }),
        h.span(`HeadlessPad  ${model.hits} hits`),
      ),
      h.div.pipe(css(cell)).children(
        HeadlessChoice(h, {
          props: {
            label: "Monitor",
            options: modes,
            value: model.mode,
            orientation: "Horizontal",
            pitch,
          },
          onEmit: ({ value }) => Message.Chose({ mode: value }),
          view: (headlessChoice) =>
            headlessChoice
              .root(h.div)
              .pipe(css(choiceBar, Var.bind(place, headlessChoice.position)))
              .children(
                modes.map((mode, index) =>
                  headlessChoice
                    .option(h.div.key(mode), index)
                    .attr("data-pressed", present(index === headlessChoice.index))
                    .pipe(css(choiceName))
                    .children(mode),
                ),
                h.div.key("mark").pipe(css(choiceMark)),
              ),
        }),
        h.span(`HeadlessChoice  ${model.mode}`),
      ),
      h.div.pipe(css(cell)).children(
        HeadlessButton(h, {
          props: { label: "Play" },
          onEmit: ({ _tag }) => Message.Pushed({ down: _tag === "Pressed" }),
          view: (headlessButton) => headlessButton.root(h.button).pipe(css(push)).children("PLAY"),
        }),
        h.span(`HeadlessButton  ${word(model.down, "down", "up")}`),
      ),
      h.div.pipe(css(cell)).children(
        HeadlessStepRow(h, {
          props: { label: "Hi-hat", steps: model.steps },
          onEmit: ({ index, on }) => Message.Stepped({ index, on }),
          view: (headlessStepRow) =>
            headlessStepRow
              .root(h.div)
              .pipe(css(stepsRow))
              .children(
                model.steps.map((_, index) =>
                  headlessStepRow.step(h.button.key(`${index}`), index).pipe(css(stepKey)),
                ),
              ),
        }),
        h.span(`HeadlessStepRow  ${model.steps.filter(Boolean).length} on`),
      ),
      h.div.pipe(css(cell)).children(
        HeadlessKillSwitch(h, {
          props: { label: "Kill audio" },
          onEmit: {
            Killed: ({ killed }) => Message.Killed({ killed }),
            Armed: () => undefined,
          },
          view: (headlessKillSwitch) =>
            headlessKillSwitch
              .root(h.div)
              .pipe(css(killBox))
              .children(
                headlessKillSwitch.button(h.button).pipe(css(killButton)).children("KILL"),
                headlessKillSwitch
                  .guard(h.button)
                  .pipe(css(killGuard, Var.bind(lift, headlessKillSwitch.lift)))
                  .children("GUARD"),
              ),
        }),
        h.span(`HeadlessKillSwitch  ${word(model.killed, "killing", "safe")}`),
      ),
    ),
});

export const mountHeadless = () =>
  within("[data-headless]", (element) => BrowserHost.mountEffect(Headless, {}, element));
