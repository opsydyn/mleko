import { BrowserHost, Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";
import { Legend, Panel, Screw, screwKinds, screwSize, screwTurns } from "@opsydyn/effect-knobs";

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

const Bits = Html.component({ name: "Bits", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    Panel(h, { label: "Bits", colourway: "Graphite", finish: "Brushed" }).children(
      h.div.pipe(css(sheet)).children(screws(h)),
    ),
});

export const mountBits = () =>
  within("[data-bits-story]", (element) => BrowserHost.mountEffect(Bits, {}, element));
