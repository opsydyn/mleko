import { Global } from "@pleat/core";

/*
 * A tall desk's decks are too narrow to print "Hot cues" beside three keys: the numbered
 * pads say what they are, and the platter keeps to the right, clear of the beat count.
 */
Global.rule('[data-layout="Tall"] .dj-pad-heading > :not(.dj-clear)', {
  display: "none",
});
Global.rule(
  '[data-layout="Tall"] .dj-jog, .dj-desk[data-layout="Tall"][data-platter="Turntable"] .dj-jog',
  {
    justifySelf: "end",
    /* And to the foot of its row, under the switch's names. */
    alignSelf: "end",
    width: "min(86%, calc(22 * var(--u)))",
  },
);
Global.rule('[data-layout="Tall"] .dj-count', {
  width: "58px",
});

/* With the legend gone, each key under the pads is wide enough to hold its own. */
Global.rule('[data-layout="Tall"] :is(.dj-clear, .dj-pfl, .dj-downbeat)', {
  width: "max(36px, calc(11.5 * var(--u)))",
});

/* The low desk's port names itself. */
Global.rule('.dj-desk[data-layout="Low"] .dj-preset > strong', {
  display: "none",
});

/*
 * The wide desk's mixer has the height for larger dials and longer faders, and the width
 * for a meter beside each fader: a ladder as tall as the fader's travel, on its outer side.
 */
Global.rule('[data-layout="Wide"] .dj-dials .dj-knob', {
  width: "calc(4.9 * var(--u))",
});
Global.rule('[data-layout="Wide"] .dj-dials', {
  gap: "calc(0.7 * var(--u))",
});
Global.rule('[data-layout="Wide"] .dj-level', {
  gridTemplateColumns: "auto auto",
  columnGap: "calc(0.9 * var(--u))",
});
Global.rule('[data-layout="Wide"] .dj-level > :is(strong, span)', {
  gridColumn: "1 / -1",
});
Global.rule(".dj-channel-meter", {
  alignSelf: "stretch",
  width: "calc(1.5 * var(--u))",
});
Global.rule('[data-layout="Wide"] .dj-level[data-side="B"] .dj-channel-meter', {
  order: "1",
  gridColumn: "2",
  gridRow: "2",
});
Global.rule('[data-layout="Wide"] .dj-level[data-side="B"] > [role="slider"]', {
  gridColumn: "1",
  gridRow: "2",
});

/* The master's two ladders, left over right, with their scale printed between them. */
Global.rule('[data-layout="Wide"] .dj-master-meters', {
  width: "calc(22 * var(--u))",
  gap: "1px",
});
Global.rule('[data-layout="Wide"] .dj-master-meters [role="meter"]', {
  height: "0.75em",
});

/* The faders and their meters keep to the edges, and the dials have the room between. */
Global.rule('[data-layout="Wide"] .dj-mix-strips', {
  gridTemplateColumns: "auto minmax(0, 1fr) auto",
  gap: "calc(1.2 * var(--u))",
});
Global.rule('[data-layout="Wide"] .dj-dial-row', {
  gridTemplateColumns: "auto minmax(0, 1fr) auto",
});

/*
 * The filter's row is the widest, with its switch and its three effects between the two
 * knobs. On a small desk its knobs give way to the switch, down to the size they had.
 */
Global.rule('[data-layout="Wide"] .dj-dial-row:last-child', {
  gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
});
Global.rule('[data-layout="Wide"] .dj-dial-row:last-child .dj-knob', {
  width: "100%",
  minWidth: "calc(3.4 * var(--u))",
  maxWidth: "calc(4.9 * var(--u))",
});
Global.rule('[data-layout="Wide"] .dj-mix-strips[data-figures]', {
  gap: "calc(2 * var(--u))",
});
