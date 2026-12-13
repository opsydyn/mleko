import { Global, When } from "@pleat/core";

const narrow = When.media("(max-width: 600px)");

/*
 * The low desk, for a short, wide space such as a phone on its side: the wide desk's
 * arrangement, with each track's card folded into two columns and larger type.
 */
Global.rule('.dj-desk[data-layout="Low"]', {
  fontSize: "calc(2.4 * var(--u))",
  "--surface-legend-unit": "calc(0.204 * var(--u))",
  "--surface-legend-floor": "7px",
  gridTemplateRows: "minmax(0, 24fr) minmax(0, 43fr) auto",
});
Global.rule('[data-layout="Low"] .dj-summary', {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)",
  gridTemplateRows: "auto auto auto minmax(0, 1fr)",
  gridTemplateAreas: '"heading heading" "name wave" "facts wave" "preset keys"',
  columnGap: "1em",
});
Global.rule('[data-layout="Low"] .dj-summary > .dj-heading', {
  gridArea: "heading",
});
Global.rule('[data-layout="Low"] .dj-track', {
  gridArea: "name",
});
Global.rule('[data-layout="Low"] .dj-wave', {
  gridArea: "wave",
  marginTop: "0.3em",
  alignSelf: "start",
});

/* The narrow waveform has room for the position and what is left, and no more: the deck's
   beat lamps stand in its heading. */
Global.rule('[data-layout="Low"] .dj-summary > .dj-heading > .dj-beats', {
  fontSize: "0.5em",
});
Global.rule('[data-layout="Low"] .dj-facts', {
  gridArea: "facts",
  margin: "0.2em 0 0",
});

/* The preset's line is folded too: its port under the readings, and its keys under the
   waveform, in two rows that reach up into what the waveform leaves of its column. */
Global.rule('[data-layout="Low"] .dj-preset', {
  display: "contents",
});
Global.rule('[data-layout="Low"] .dj-cart', {
  gridArea: "preset",
  alignSelf: "end",
});
Global.rule('.dj-desk[data-layout="Low"] .dj-programs[data-place="row"]', {
  /* Two rows of them, or the pair that stands in their place, are no taller than what a
     low desk drawn to the full width of its space leaves under its waveform. */
  "--dj-program-key": "clamp(12px, calc(3.1 * var(--u) - 2px), 24px)",
  gridArea: "keys",
  alignSelf: "end",
  justifySelf: "end",
  width: "min(100%, var(--dj-program-block))",
  padding: "0",
});

/* The low desk's pair is the block its two rows were. */
Global.rule('.dj-desk[data-layout="Low"] .dj-programs[data-place="row"][data-keys="skip"]', {
  "--dj-program-block": "calc(5 * var(--dj-program-key) + 12px)",
  "--program-skip-size": "calc(2 * var(--dj-program-key) + 4px)",
});
Global.rule('[data-layout="Low"] .dj-deck-tools', {
  gridTemplateColumns: "auto auto minmax(0, 1fr)",
  padding: "0 0 0.4em",
});
Global.rule('[data-layout="Low"] .dj-jog', {
  width: "calc(26 * var(--u))",
});
Global.rule('.dj-desk[data-layout="Low"][data-platter="Turntable"] .dj-jog', {
  width: "calc(30 * var(--u))",
});
Global.rule(
  '[data-layout="Low"] .dj-tempo > [role="slider"], [data-layout="Low"] .dj-level > [role="slider"]',
  {
    width: "calc(5.5 * var(--u))",
  },
);
Global.rule('[data-layout="Low"] .dj-cues', {
  maxWidth: "calc(30 * var(--u))",
});

/* The low desk's mixer is narrow: each strip is as wide as its fader's legend, and the
   dials have the rest. The filter's switch, with its colours beside it, is wider than the
   room between two knobs, so it has its row to itself, and each channel's filter knob
   stands at the foot of that channel's strip, level with it. */
Global.rule('[data-layout="Low"] .dj-mix-strips', {
  gridTemplateColumns: "auto minmax(0, 1fr) auto",
  margin: "0 0 0.3em",
  /* Measured, so the dials can be sized to the height the switch leaves them. */
  containerType: "size",
});

/* The switch keeps the height a finger needs, whatever the desk's unit: the four dials
   over it share what is left of the strips' height, and are no larger than the unit asks. */
Global.rule('[data-layout="Low"] .dj-dials .dj-knob', {
  width: "min(calc(4.6 * var(--u)), calc((100cqh - 44px - 2.5 * var(--u)) / 4))",
});
Global.rule('[data-layout="Low"] .dj-level', {
  alignSelf: "stretch",
  alignContent: "space-between",
});
Global.rule('[data-layout="Low"] .dj-dial-row[data-alone]', {
  gridTemplateColumns: "minmax(0, 1fr)",
});

/* On the smallest phones the pads' heading has no room for its legend beside the Clear
   key, which says what the pads are for. */
Global.rule(
  '[data-layout="Low"] .dj-pad-heading > :not(.dj-clear)',
  {
    display: "none",
  },
  { when: narrow },
);
Global.rule(
  '[data-layout="Low"] .dj-pad-heading',
  {
    justifyContent: "flex-end",
  },
  { when: narrow },
);

/* The keys keep the width their legends are printed at, however small the desk's unit. */
Global.rule('[data-layout="Low"] .dj-clear', {
  width: "max(40px, calc(8 * var(--u)))",
});
Global.rule('[data-layout="Low"] :is(.dj-pfl, .dj-downbeat)', {
  width: "max(40px, calc(9 * var(--u)))",
});
Global.rule('[data-layout="Low"] .dj-match', {
  width: "max(56px, calc(10 * var(--u)))",
});

/* The low desk's Cue and Play are keys a finger can find, however small its unit. */
Global.rule('[data-layout="Low"] .dj-round', {
  width: "max(28px, calc(4.8 * var(--u)))",
});
Global.rule('[data-layout="Low"] .dj-knob', {
  width: "calc(4.6 * var(--u))",
});
Global.rule('[data-layout="Low"] .dj-nudges', {
  "--dj-nudge-size": "calc(4 * var(--u))",
});
Global.rule(".dj-master", {
  display: "flex",
  alignItems: "center",
  gap: "0.8em",
  justifyContent: "center",
  marginTop: "0.35em",
});
Global.rule(".dj-master-meters", {
  display: "grid",
  gap: "2px",
  width: "calc(14 * var(--u))",
});
Global.rule('.dj-master-meters [role="meter"]', {
  height: "0.55em",
});
Global.rule(".dj-nudges button > :last-child", {
  fontSize: "0.8em",
});
Global.rule(".dj-headphone-settings, .dj-cue-setting", {
  display: "flex",
  gap: "0.55em",
  alignItems: "center",
  flexWrap: "wrap",
});
Global.rule(".dj-headphone-settings", {
  gap: "1.2em",
});
Global.rule(".dj-phones", {
  display: "block",
  flex: "none",
  width: "max(104px, calc(14 * var(--u)))",
  height: "max(22px, calc(3.8 * var(--u)))",
});
