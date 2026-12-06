import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Legend, Pad, StepRow, Toggle } from "@opsydyn/effect-knobs";
import { Boolean as Bool, Match, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  barAt,
  barStart,
  loopBars,
  pattern,
  position,
  stepAt,
  Transport,
  transport,
  transports,
} from "../../state/desk.ts";
import { captioned, Module, Title } from "../parts.ts";

// The pads: a cue for each bar of the loop, the bar's sixteen steps, and Run and Stop.
// A pad moves the deck's loop, the row is what the mixer's meters play, and the switch
// is the deck's own Play, from the other side of the desk.

const Message = UiSchema.TaggedEnum({
  Struck: { bar: Schema.Number },
  StepToggled: { index: Schema.Number, on: Schema.Boolean },
  Switched: { to: Transport },
});

const cues = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: "10px",
  width: "100%",
  maxWidth: "220px",
});
const steps = Style.make({ width: "100%", maxWidth: "280px" });
const toggle = Style.make({ width: "96px" });

// Orange for the bar that opens the loop, cream for the rest: the brand's two colours.
const padColours = ["#FF5500", "#FAEDDA", "#FAEDDA", "#FAEDDA"] as const;
const cueText = (playing: boolean) =>
  Bool.match(playing, { onTrue: () => "playing", onFalse: () => "ready" });
const chosen = (value: string): Transport =>
  Match.value(value).pipe(
    Match.when("Run", () => "Run" as const),
    Match.orElse(() => "Stop" as const),
  );

export const Pads = Html.component({
  name: "Pads",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Message,
  reads: { position, transport, pattern },
}).make({
  init: () => null,
  update: {
    Struck: ($, { bar }) => $.run(position.set(barStart(bar))),
    StepToggled: ($, { index, on }) =>
      $.run(
        pattern.set(
          $.reads.pattern.map((was, at) =>
            Bool.match(at === index, { onTrue: () => on, onFalse: () => was }),
          ),
        ),
      ),
    Switched: ($, { to }) => $.run(transport.set(to)),
  },
  view: (h) => {
    const running = h.reads.transport === "Run";
    const bar = barAt(h.reads.position);
    return Module(h, "Pads").children(
      Title(h, "Pads"),
      h.div.pipe(css(cues)).children(
        Array.from({ length: loopBars }, (_, index) =>
          Pad(h, {
            key: `cue.${index}`,
            props: {
              label: `Cue bar ${index + 1}`,
              status: cueText(running && bar === index),
              color: padColours[index] ?? padColours[1],
              lit: bar === index,
            },
            onEmit: {
              Struck: () => Message.Struck({ bar: index }),
              Held: () => undefined,
              Released: () => undefined,
            },
          }),
        ),
      ),
      Legend(h, "Cue · bars 1 to 4"),
      h.div.pipe(css(steps)).children(
        StepRow(h, {
          props: {
            label: "Steps",
            steps: h.reads.pattern,
            playing: Bool.match(running, {
              onTrue: () => stepAt(h.reads.position),
              onFalse: () => -1,
            }),
            colors: ["#FF5500", "#FAEDDA"],
          },
          onEmit: ({ index, on }) => Message.StepToggled({ index, on }),
        }),
      ),
      Legend(h, "Steps"),
      h.div.pipe(css(captioned)).children(
        h.div.pipe(css(toggle)).children(
          Toggle(h, {
            props: {
              label: "Transport",
              options: transports,
              value: h.reads.transport,
              orientation: "Horizontal",
              feedback: true,
            },
            onEmit: ({ value }) => Message.Switched({ to: chosen(value) }),
          }),
        ),
        Legend(h, "Stop · Run"),
      ),
    );
  },
});
