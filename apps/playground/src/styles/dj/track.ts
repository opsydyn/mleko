import { Global, When } from "@pleat/core";

/* The waveform takes whatever height the card has left. */
Global.rule(".dj-wave", {
  flex: "1",
  minHeight: "0",
  display: "flex",
  flexDirection: "column",
  padding: "0.38em 0.55em 0.3em",
  marginTop: "0.7em",
  borderRadius: "4px",
  border: "1px solid var(--dj-edge)",
  background: "var(--dj-well, #121819)",
  "--knob-accent": "var(--dj-side)",
});
Global.rule('.dj-wave [role="slider"]', {
  flex: "1",
  minHeight: "1.6em",
  height: "auto",
  background: "transparent",
  boxShadow: "none",
});
Global.rule(".dj-clock", {
  display: "flex",
  justifyContent: "space-between",
  marginTop: "0.18em",
  fontSize: "0.78em",
  color: "var(--dj-muted)",
});
Global.rule(".dj-clock strong", {
  color: "var(--dj-side)",
});

/* A deck's beat lamps, where they stand under its waveform. */
Global.rule(".dj-clock > .dj-beats", {
  alignItems: "center",
  gap: "0.42em",
  fontSize: "0.8em",
});

/* The deck's readings are the library's display, scaled with the desk. */
Global.rule(".dj-facts", {
  display: "flex",
  margin: "0.7em 0 0.75em",
  "--lcd-unit": "calc(0.17 * var(--u))",
});
Global.rule('.dj-facts > [role="group"]', {
  justifyContent: "flex-start",
  padding: "0.45em 0.7em",
});
Global.rule('.dj-facts [role="img"]', {
  gap: "0.3em",
});
Global.rule(".dj-preset", {
  display: "flex",
  alignItems: "center",
  gap: "0.65em",
  borderTop: "1px solid var(--dj-rule)",
  paddingTop: "0.6em",
});
Global.rule(".dj-preset > strong", {
  "--surface-ink-dim": "var(--dj-side)",
});

/* Beside the tempo readings, at the far end of their line, the two rows are as tall as
   the readings: the keys are sized from the desk's unit, and the block is five of them
   wide with the gaps between. */
Global.rule('.dj-programs[data-place="beside"]', {
  "--dj-program-key": "clamp(16px, calc(2.9 * var(--u) - 2px), 28px)",
  flex: "none",
  width: "calc(5 * var(--dj-program-key) + 12px)",
  alignSelf: "center",
  marginLeft: "auto",
});

/* On an upright desk with the height for them, the two rows are a block as wide as five
   keys, under the port, in the middle of a line of its own. */
Global.rule('.dj-programs[data-place="row"][data-keys="ten"]', {
  "--dj-program-key": "clamp(20px, calc(4.2 * var(--u)), 28px)",
  "--dj-program-block": "calc(5 * var(--dj-program-key) + 12px)",
  flex: "none",
  width: "100%",
  minWidth: "0",
  paddingInline: "max(0px, calc((100% - var(--dj-program-block)) / 2))",
});
Global.rule('.dj-preset:has(> .dj-programs[data-place="row"][data-keys="ten"])', {
  flexWrap: "wrap",
});

/* Held upright, the desk is tall and narrow. Every pixel of the keys' height is taken
   from its picture, so they are as large as a finger needs and no larger. */
Global.rule('.dj-desk[data-layout="Tall"] .dj-programs[data-place="row"][data-keys="ten"]', {
  "--dj-program-key": "clamp(18px, calc(4.4 * var(--u)), 22px)",
});

/* Where a desk's ten keys would be too small for a finger, a pair of skip keys stands in
   their place. Beside the wide desk's readings the pair is the block the two rows were. */
Global.rule('.dj-programs[data-place="beside"][data-keys="skip"]', {
  "--program-skip-size": "calc(2 * var(--dj-program-key) + 4px)",
});

/* On an upright desk with no height for two rows, the pair stands at the end of the
   port's line, which it makes as tall as a finger needs. */
Global.rule('.dj-programs[data-place="row"][data-keys="skip"]', {
  "--program-skip-size": "clamp(24px, calc(7 * var(--u)), 32px)",
  flex: "none",
  minWidth: "0",
  width: "calc(2 * var(--program-skip-size) + 14px)",
});

/* A square desk on its side has a short, wide card: its line holds the port and the pair
   and no more, and the port names itself. */
Global.rule(
  '.dj-desk[data-layout="Square"] .dj-preset > strong',
  {
    display: "none",
  },
  { when: When.media("(orientation: landscape)") },
);

/* A phone's line has no room for the port's legend either, and its keys are no wider
   than they are tall, so that the port can name what it holds. Nor has a square desk's,
   however it is turned, once the pair of keys is on that line: with the legend there the
   port was left room for two letters of its preset's name. */
Global.rule(
  '.dj-desk:is([data-layout="Tall"], [data-layout="Square"]) .dj-preset:has(> .dj-programs[data-keys="skip"]) > strong',
  {
    display: "none",
  },
);
Global.rule(
  '.dj-desk:is([data-layout="Tall"], [data-layout="Square"]) .dj-programs[data-place="row"][data-keys="skip"]',
  {
    width: "calc(2 * var(--program-skip-size) + 4px)",
  },
);

/* A small square desk's card is narrow too: its pair is a little smaller, still a finger's
   width each, and the port has the room to name its preset whole. */
Global.rule('.dj-desk[data-layout="Square"] .dj-programs[data-place="row"][data-keys="skip"]', {
  "--program-skip-size": "clamp(24px, calc(5.4 * var(--u)), 32px)",
});

/* The preset's cartridge port, as tall as the row's caption allows. */
Global.rule(".dj-cart", {
  display: "block",
  flex: "1",
  minWidth: "0",
  height: "1.56em",
});
Global.rule(".dj-program", {
  display: "grid",
  gridTemplateRows: "auto minmax(0, 1fr)",
  overflow: "hidden",
  background: "var(--dj-screen, #080a0a)",
});
Global.rule(".dj-program .dj-heading", {
  padding: "0.5em 0.85em",
  background: "var(--dj-screen-head, #121616)",
});
Global.rule(".dj-program .dj-heading h2::before", {
  background: "var(--dj-live, #a4d89e)",
});
