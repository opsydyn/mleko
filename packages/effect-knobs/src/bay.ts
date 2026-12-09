import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";

import { Rail, railHeight } from "./rail.ts";
import { Screw, screwSize, screwTurns } from "./screw.ts";
import { forced } from "./skin.ts";
import { Panel, type Colourway, type Finish } from "./surface.ts";
import { rackUnit } from "./synth-panel.ts";

// A bit: a bay, a row of a rack's case given to something that is not a module, a screen
// say, so that it is held in the case with the modules and not beside it. The rails run
// along it above and below as along a row, over the same dark slot, and a plain plate is
// screwed between them at its four corners, holding whatever the caller puts in it.
//
// It is as tall as its host makes it, or as its contents need, and its rails are the same
// share of its height as a row's rails are of a row's: set beside a row of the same
// height, its rails carry straight on from the row's.

const rowMm = 133.35;
const plateMm = 128.5;
const lipMm = Math.round(((rowMm - plateMm) / 2) * 1000) / 1000;
const unitMm = 5.08;
const mm = (value: number) => `calc(${Math.round((value / unitMm) * 1000) / 1000} * ${rackUnit})`;

const bay = Style.make({
  display: "grid",
  gridTemplateRows: `${lipMm}fr ${plateMm}fr ${lipMm}fr`,
  gridTemplateColumns: "minmax(0, 1fr)",
  minWidth: "0",
  minHeight: "0",
  background: "linear-gradient(180deg, #050505, #111214 50%, #050505)",
});
// A punched plate, as a module's is, with room in its corners for the screws. Its contents
// sit in the middle of one cell as large as the plate allows, which a child can stretch to
// fill; it holds no size of its own, so anything fixed to the window inside it is not held.
const plate = Style.make({
  boxSizing: "border-box",
  display: "grid",
  gridTemplateRows: "minmax(0, 1fr)",
  gridTemplateColumns: "minmax(0, 1fr)",
  placeItems: "center",
  minWidth: "0",
  minHeight: "0",
  padding: `${mm(3)} ${mm(11)}`,
  borderRadius: mm(0.6),
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.14), inset 1px 0 0 rgb(255 255 255 / 0.05), inset -1px 0 0 rgb(0 0 0 / 0.35), inset 0 -1px 0 rgb(0 0 0 / 0.5), 0 2px 3px -1px rgb(0 0 0 / 0.7)",
}).pipe(Style.when(forced, { boxShadow: "none" }));
// An M3 pan head in each corner, centred on its hole.
const screw = Style.make({
  position: "absolute",
  marginLeft: mm(-2.7),
  marginTop: mm(-2.7),
});
const corners = [
  Style.make({ top: mm(3), left: mm(5) }),
  Style.make({ top: mm(3), right: mm(5), marginLeft: "0", marginRight: mm(-2.7) }),
  Style.make({ bottom: mm(3), left: mm(5), marginTop: "0", marginBottom: mm(-2.7) }),
  Style.make({
    bottom: mm(3),
    right: mm(5),
    marginLeft: "0",
    marginRight: mm(-2.7),
    marginTop: "0",
    marginBottom: mm(-2.7),
  }),
] as const;

/**
 * A bay in a rack's case: rails above and below, and a plate between them, screwed in at
 * its corners, holding `contents`. Name it for what it holds; the plate is its group.
 */
export const Bay = <M>(
  h: Html.H<M>,
  options: {
    /** What the bay holds, for assistive technology, e.g. "Main screen". */
    readonly label: string;
    readonly contents: View.Children<M, never>;
    readonly finish?: Finish | undefined;
    readonly colourway?: Colourway | undefined;
  },
) => {
  const turns = screwTurns(options.label, corners.length);
  return h.div
    .attr("data-bay", "")
    .pipe(css(bay))
    .children(
      Rail(h, { edge: "Top" })
        .key("rail-top")
        .pipe(css(Var.bind(railHeight, "100%"))),
      Panel(h, { label: options.label, finish: options.finish, colourway: options.colourway })
        .key("plate")
        .attr("data-bay-plate", "")
        .pipe(css(plate))
        .children(
          ...corners.map((corner, i) =>
            Screw(h, { kind: "Cross", turn: turns[i] ?? 0 })
              .key(`screw-${i}`)
              .pipe(css(screw, corner, Var.bind(screwSize, mm(5.4)))),
          ),
          ...options.contents,
        ),
      Rail(h, { edge: "Bottom" })
        .key("rail-bottom")
        .pipe(css(Var.bind(railHeight, "100%"))),
    );
};
