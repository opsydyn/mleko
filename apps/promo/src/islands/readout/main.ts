import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Lcd, Led } from "@opsydyn/effect-knobs";
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { onBeat, position, tempo, transport } from "../../state/desk.ts";
import { palette } from "../../styles/tokens.ts";

// The header's display: the desk's tempo, and a lamp on every beat while it runs. It
// owns nothing. Everything it shows is another island's doing.

const frame = Style.make({ display: "flex", alignItems: "center", gap: "10px" });
const pane = Style.make({ width: "118px" });

export const Readout = Html.component({
  name: "Readout",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  reads: { tempo, transport, position },
}).make({
  init: () => null,
  update: ({ model }) => model,
  view: (h) =>
    h.div.pipe(css(frame)).children(
      Led(h, {
        on: h.reads.transport === "Run" && onBeat(h.reads.position),
        color: palette.orange,
        label: "Beat",
      }),
      h.div.pipe(css(pane)).children(
        Lcd(h, {
          label: "Tempo",
          ink: palette.orange,
          readouts: [{ caption: "BPM", value: h.reads.tempo.toFixed(1), digits: 4 }],
        }),
      ),
    ),
});
