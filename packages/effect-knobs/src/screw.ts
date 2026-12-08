import type { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";

import { forced } from "./skin.ts";

// A bit: a screw, drawn once and used wherever a panel or a case is fixed. It does nothing
// when touched and says nothing to assistive technology. Its head is lit from above and
// stays lit from above whichever way it is turned: only the recess turns.

/** The heads a screw can have. */
export const screwKinds = ["Cross", "Slot", "Hex"] as const;
export type ScrewKind = (typeof screwKinds)[number];

// Screws driven home by hand stop where the thread does: each at its own angle, but the
// same one every time it is drawn. The angles come from a seed the caller gives.
const hashOf = (text: string) =>
  Array.from(text).reduce(
    (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619),
    2166136261,
  );
// Steps that never bring two of a set of four screws to the same angle.
const spread = [0, 31, 58, 17] as const;

/**
 * How far each of a set of up to four screws is turned, in degrees from 0 to 90, seeded by
 * `seed`: the same every time for the same seed, and never two alike in one set.
 */
export const screwTurns = (seed: string, count: number): ReadonlyArray<number> => {
  const base = (hashOf(seed) >>> 0) % 90;
  return spread
    .slice(0, Math.max(0, Math.min(count, spread.length)))
    .map((step) => (base + step) % 90);
};

/** How wide a screw's head is drawn. Its host sets it; 12px if nothing does. */
export const screwSize = Var.string("screw-size", { fallback: "12px" });
const turn = Var.string("screw-turn", { fallback: "0deg" });

// The head: a polished dome in its hole, lit from above.
const head = Style.make({
  position: "relative",
  display: "inline-block",
  flex: "none",
  width: screwSize,
  height: screwSize,
  borderRadius: "50%",
  pointerEvents: "none",
  background:
    "radial-gradient(circle at 38% 28%, #fbfbf8 0, #d3d5d6 22%, #9a9ea2 55%, #5d6165 82%, #3c3f42 100%)",
  boxShadow:
    "0 0 0 0.5px rgb(0 0 0 / 0.55), 0 0.6px 1px rgb(0 0 0 / 0.6), 0 1.5px 2.5px -0.5px rgb(0 0 0 / 0.45)",
}).pipe(
  Style.when(When.after, {
    content: '""',
    position: "absolute",
    transform: `rotate(${turn})`,
  }),
  // In forced colours a ring in the text colour, its recess drawn in the text colour too.
  // The recess is drawn in system colours alone, so the browser may keep its gradients.
  Style.when(forced, {
    forcedColorAdjust: "none",
    boxSizing: "border-box",
    background: "Canvas",
    border: "1px solid CanvasText",
    boxShadow: "none",
  }),
);

// A slot cut across the head, dark, with a lit lower lip.
const slotCut = "transparent 40%, #2a2c2f 40%, #1a1b1d 55%, #8d9195 60%, transparent 60%";
const slotLine = "transparent 44%, CanvasText 44% 56%, transparent 56%";
const recesses: Readonly<Record<ScrewKind, Style.Style>> = {
  // Two slots crossing, as an M3 pan head has.
  Cross: Style.make({}).pipe(
    Style.when(When.after, {
      inset: "22%",
      background: [`linear-gradient(0deg, ${slotCut})`, `linear-gradient(90deg, ${slotCut})`].join(
        ", ",
      ),
      borderRadius: "12%",
    }),
    Style.when(When.all(forced, When.after), {
      background: [
        `linear-gradient(0deg, ${slotLine})`,
        `linear-gradient(90deg, ${slotLine})`,
      ].join(", "),
    }),
  ),
  // One slot, right across the head.
  Slot: Style.make({}).pipe(
    Style.when(When.after, {
      inset: "14%",
      background: `linear-gradient(0deg, ${slotCut})`,
      borderRadius: "50%",
    }),
    // One line has less to show than a cross, so it is drawn heavier.
    Style.when(When.all(forced, When.after), {
      background: "linear-gradient(0deg, transparent 34%, CanvasText 34% 66%, transparent 66%)",
    }),
  ),
  // A hexagonal socket for a key.
  Hex: Style.make({}).pipe(
    Style.when(When.after, {
      inset: "28%",
      background: "radial-gradient(circle at 50% 70%, #3a3c40, #141517 60%)",
      clipPath: "polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%)",
    }),
    Style.when(When.all(forced, When.after), { background: "CanvasText" }),
  ),
};

/**
 * A screw, as decoration. `turn` is how far its recess is turned, in degrees: give each
 * one its own from `screwTurns`. Its host places it, and sizes it with `screwSize`.
 */
export const Screw = <M>(
  h: Html.H<M>,
  options: { readonly kind: ScrewKind; readonly turn: number },
) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-screw": options.kind })
    .pipe(css(head, recesses[options.kind], Var.bind(turn, `${options.turn}deg`)));
