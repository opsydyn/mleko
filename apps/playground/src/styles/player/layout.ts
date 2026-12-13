import { Global, When } from "@pleat/core";
import { gridReadingOrder } from "../reading-order";

const phone = When.media("(max-width: 640px)");
const landscapePhone = When.media("(max-height: 500px) and (min-width: 641px)");

/* A case adds a third to the unit's height, so with one on the page scrolls as well. */
Global.rule(
  'main:not([data-view="DJ"], [data-view="Rack"]):has(#controls [role="group"][aria-label="Player"])',
  {
    height: "auto",
    minHeight: "100dvh",
    gridTemplateRows: "auto var(--player-picture, 52dvh) auto",
  },
);

/* Where the top line cannot hold both, the memory drops under the title. There it is
   measured, so that on the narrowest phone its ten keys stand in two rows of five and not
   in one row of keys too small to press. */
Global.rule(
  ".player-now > .player-programs",
  {
    gridColumn: "1 / -1",
    gridRow: "auto",
    width: "min(100%, 420px)",
    marginTop: "4px",
    containerType: "inline-size",
  },
  { when: When.media("(max-width: 900px)") },
);

/* Narrower, the rack drops under the slots and keys. */
Global.rule(
  ".player-deck",
  {
    gridTemplateColumns: "minmax(0, 1fr) auto",
  },
  { when: When.media("(max-width: 1180px)") },
);
Global.rule(
  ".player-rack",
  {
    gridColumn: "1 / -1",
    justifyContent: "space-between",
  },
  { when: When.media("(max-width: 1180px)") },
);

/* On a phone the keys take their own row, and the controls a thumb cannot use well go.
   That row is the first under the scrubber, as on a portable player: the panel is taller
   than the screen here, and Play is not something to scroll for. The keyboard goes
   through the panel in the order it is drawn, where the browser knows how. */

/* On the shortest phones the picture gives up a little, so the keys clear the foot. */
Global.rule(
  'main:not([data-view="DJ"], [data-view="Rack"])',
  {
    "--player-picture": "min(52dvh, calc(100dvh - 290px))",
  },
  { when: phone },
);
Global.rule(
  ".player-deck",
  {
    gridTemplateColumns: "minmax(0, 1fr)",
    ...gridReadingOrder,
  },
  { when: phone },
);
Global.rule(
  ".player-keys",
  {
    order: "-1",
    justifyContent: "center",
  },
  { when: phone },
);
Global.rule(
  ".player-rack",
  {
    flexWrap: "wrap",
    justifyContent: "center",
    gap: "8px 2px",
  },
  { when: phone },
);
Global.rule(
  ".player-display",
  {
    flex: "1 1 100%",
    display: "grid",
    justifyContent: "center",
    marginRight: "0",
  },
  { when: phone },
);
Global.rule(
  '.player-dial[data-dial="scrub"], .player-dial[data-dial="zoom"]',
  {
    display: "none",
  },
  { when: phone },
);
Global.rule(
  ".player-close",
  {
    marginLeft: "0",
  },
  { when: phone },
);

/* A phone on its side is wide and very short. The keys stand at the end of the
   scrubber's line, the picture gives up what that line needs, and so the picture, the
   track's position and Play are on the first screen there too. The rest of the panel
   follows under them as it did. */
Global.rule(
  'main:not([data-view="DJ"], [data-view="Rack"])',
  {
    "--player-picture": "min(52dvh, calc(100dvh - 204px))",
  },
  { when: landscapePhone },
);
Global.rule(
  ".player",
  {
    gridTemplateColumns: "minmax(0, 1fr) auto",
    columnGap: "16px",
    alignItems: "center",
    ...gridReadingOrder,
  },
  { when: landscapePhone },
);
Global.rule(
  ".player > *, .player-deck > *",
  {
    gridColumn: "1 / -1",
  },
  { when: landscapePhone },
);
Global.rule(
  ".player-deck",
  {
    display: "contents",
  },
  { when: landscapePhone },
);
Global.rule(
  ".player > .player-wave",
  {
    gridColumn: "1",
    gridRow: "1",
  },
  { when: landscapePhone },
);
Global.rule(
  ".player-deck > .player-keys",
  {
    gridColumn: "2",
    gridRow: "1",
  },
  { when: landscapePhone },
);
Global.rule(
  ".player-rack",
  {
    justifyContent: "space-between",
  },
  { when: landscapePhone },
);
