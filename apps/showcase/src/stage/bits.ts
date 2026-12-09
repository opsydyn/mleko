import { BrowserHost, Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";
import {
  Bezel,
  bezelKinds,
  Scribe,
  Socket,
  Blank,
  Grip,
  Rail,
  railHeight,
  rackUnit,
  Lamp,
  lampColours,
  lampKinds,
  lampSize,
  Legend,
  Panel,
  Plug,
  plugSize,
  Screw,
  screwKinds,
  screwSize,
  screwTurns,
} from "@opsydyn/effect-knobs";

import { within } from "./decide";

// The Bits story: every small part the library draws, each kind side by side, on a panel
// so it is seen as it is meant to be. Each bit gets a section as it is made.

// Each kind is shown at the size it is used, and larger, to see its detail.
const sizes = ["12px", "24px", "48px"] as const;

const sheet = Style.make({ display: "grid", gap: "20px" });
const section = Style.make({ display: "grid", gap: "14px", justifyItems: "start" });
const row = Style.make({
  display: "grid",
  gridTemplateColumns: `repeat(${screwKinds.length}, minmax(96px, auto))`,
  gap: "24px",
  alignItems: "end",
});
const cell = Style.make({ display: "grid", gap: "10px", justifyItems: "center" });
const heads = Style.make({ display: "flex", gap: "12px", alignItems: "center" });

const screws = (h: Html.H<never>) =>
  h.div
    .key("screws")
    .attr("data-bits", "screws")
    .pipe(css(section))
    .children(
      Legend(h, "Screws", { size: "Large", tone: "Ink" }),
      h.div.pipe(css(row)).children(
        screwKinds.map((kind) => {
          // Each screw in a set is turned its own way, as one driven home by hand is.
          const turns = screwTurns(`bits-${kind}`, sizes.length);
          return h.div
            .key(kind)
            .pipe(css(cell))
            .children(
              h.div.pipe(css(heads)).children(
                sizes.map((size, i) =>
                  Screw(h, { kind, turn: turns[i]! })
                    .key(size)
                    .pipe(css(Var.bind(screwSize, size))),
                ),
              ),
              Legend(h, kind),
            );
        }),
      ),
    );

// Each lamp kind, in every colour, at each step of its level from dark to fully lit.
const levels = [0, 0.25, 0.5, 1] as const;
const lampSizes = { Round: "14px", Segment: "14px", Jewel: "16px" } as const;
const grid = Style.make({
  display: "grid",
  gridTemplateColumns: `auto repeat(${lampColours.length}, auto)`,
  gap: "14px 28px",
  alignItems: "center",
});

const lamps = (h: Html.H<never>) =>
  h.div
    .key("lamps")
    .attr("data-bits", "lamps")
    .pipe(css(section))
    .children(
      Legend(h, "Lamps", { size: "Large", tone: "Ink" }),
      h.div.pipe(css(grid)).children(
        h.span.key("corner"),
        ...lampColours.map((colour) => h.span.key(colour).children(Legend(h, colour))),
        ...lampKinds.flatMap((kind) => [
          h.span.key(`${kind}-name`).children(Legend(h, kind)),
          ...lampColours.map((colour) =>
            h.div
              .key(`${kind}-${colour}`)
              .pipe(css(heads))
              .children(
                levels.map((level) =>
                  Lamp(h, { kind, colour, level })
                    .key(`${level}`)
                    .pipe(css(Var.bind(lampSize, lampSizes[kind]))),
                ),
              ),
          ),
        ]),
      ),
    );

// A plug on each colour of cable the rack's story uses, at the size it is seated and larger.
const cableColours = ["#26272b", "#c8442e", "#2f7fd6", "#e0b23a", "#3aa86b"] as const;
const plugs = (h: Html.H<never>) =>
  h.div
    .key("plugs")
    .attr("data-bits", "plugs")
    .pipe(css(section))
    .children(
      Legend(h, "Plugs", { size: "Large", tone: "Ink" }),
      h.div.pipe(css(heads)).children(
        cableColours.flatMap((colour) =>
          ["20px", "40px"].map((size) =>
            Plug(h, { colour })
              .key(`${colour}-${size}`)
              .pipe(css(Var.bind(plugSize, size))),
          ),
        ),
      ),
    );

// The rack's parts: a short run of rail above and below, blanks of a few widths, a grip.
const run = Style.make({ display: "grid", gap: "4px", width: "260px" });
const blanks = Style.make({ display: "flex", gap: "16px", alignItems: "flex-end" });
const gripBox = Style.make({ width: "33px", height: "15px", opacity: "0.45", color: "#e8e6df" });
const rack = (h: Html.H<never>) =>
  h.div
    .key("rack")
    .attr("data-bits", "rack")
    .pipe(css(section))
    .children(
      Legend(h, "Rack parts", { size: "Large", tone: "Ink" }),
      h.div.pipe(css(heads)).children(
        h.div
          .key("rails")
          .pipe(css(run, Var.bind(railHeight, "8px")))
          .children(Rail(h, { edge: "Top" }), Rail(h, { edge: "Bottom" }), Legend(h, "Rail")),
        h.div
          .key("blanks")
          .pipe(css(blanks, Var.bind(rackUnit, "9px")))
          .children([2, 4, 8].map((width) => Blank(h, { width }).key(`${width}`))),
        h.div
          .key("grip")
          .pipe(css(cell))
          .children(h.div.pipe(css(gripBox)).children(Grip(h)), Legend(h, "Grip")),
      ),
    );

// The panel's parts: a socket at rest and holding a cable, the scribed lines, and the
// bezel round a gauge, plain and glazed.
const socketBox = Style.make({ width: "44px" });
const ruled = Style.make({
  display: "grid",
  gap: "10px",
  width: "140px",
  height: "60px",
  position: "relative",
  borderRadius: "8px",
  gridTemplateColumns: "1fr 1px 1fr",
  alignItems: "center",
});
const well = Style.make({ width: "120px", height: "56px" });
const panelParts = (h: Html.H<never>) =>
  h.div
    .key("panel")
    .attr("data-bits", "panel")
    .pipe(css(section))
    .children(
      Legend(h, "Panel parts", { size: "Large", tone: "Ink" }),
      h.div.pipe(css(heads)).children(
        h.div
          .key("sockets")
          .pipe(css(cell))
          .children(
            h.div.pipe(css(heads)).children(
              h.div.key("idle").pipe(css(socketBox)).children(Socket(h)),
              h.div
                .key("accepts")
                .pipe(css(socketBox))
                .children(Socket(h, { accepts: true })),
              h.div
                .key("held")
                .pipe(css(socketBox))
                .children(Socket(h, { held: true })),
            ),
            Legend(h, "Socket"),
          ),
        h.div
          .key("scribes")
          .pipe(css(cell))
          .children(
            h.div
              .pipe(css(ruled))
              .children(
                Scribe(h, { kind: "Outline" }).key("outline"),
                Scribe(h, { kind: "Across" }).key("across"),
                Scribe(h, { kind: "Down" }).key("down"),
                Scribe(h, { kind: "Across" }).key("across-2"),
              ),
            Legend(h, "Scribe"),
          ),
        ...bezelKinds.map((kind) =>
          h.div
            .key(kind)
            .pipe(css(cell))
            .children(
              Bezel(h, { kind }).children(h.div.pipe(css(well))),
              Legend(h, `${kind} bezel`),
            ),
        ),
      ),
    );

const Bits = Html.component({ name: "Bits", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    Panel(h, { label: "Bits", colourway: "Graphite", finish: "Brushed" }).children(
      h.div.pipe(css(sheet)).children(screws(h), lamps(h), plugs(h), rack(h), panelParts(h)),
    ),
});

export const mountBits = () =>
  within("[data-bits-story]", (element) => BrowserHost.mountEffect(Bits, {}, element));
