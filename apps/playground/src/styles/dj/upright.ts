import { Global } from "@pleat/core";
import { gridReadingOrder } from "../reading-order";

/*
 * The tall desk, for a portrait space: the picture on top, then each deck's track and
 * transport side by side, then the mixer laid across the full width. The square desk is
 * the same below a row that keeps the picture between the two tracks.
 */
Global.rule('.dj-desk:is([data-layout="Tall"], [data-layout="Square"])', {
  "--gap": "calc(1.5 * var(--u))",
  fontSize: "calc(2.55 * var(--u))",
  "--surface-legend-unit": "calc(0.217 * var(--u))",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gridTemplateRows: "minmax(0, 1fr) auto auto auto auto",
  gridTemplateAreas:
    '"program program" "summaryA summaryB" "transportA transportB" "mixer mixer" "routing routing"',
});
Global.rule('.dj-desk[data-layout="Square"]', {
  "--gap": "calc(1.5 * var(--u))",
  fontSize: "calc(2.2 * var(--u))",
  "--surface-legend-unit": "calc(0.187 * var(--u))",
  /* In a window this small the desk is a scale model of itself, and its legends go with it. */
  "--surface-legend-floor": "7px",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gridTemplateRows: "minmax(0, 1fr) auto auto auto",
  gridTemplateAreas: '"monitors monitors" "transportA transportB" "mixer mixer" "routing routing"',
});
Global.rule('[data-layout="Square"] .dj-monitors', {
  gridArea: "monitors",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1fr)",
});
Global.rule(
  '[data-layout="Tall"] .dj-monitors, :is([data-layout="Tall"], [data-layout="Square"]) .dj-console',
  {
    display: "contents",
  },
);
Global.rule('[data-layout="Tall"] .dj-program', {
  gridArea: "program",
});
Global.rule('[data-layout="Tall"] .dj-summary[data-side="A"]', {
  gridArea: "summaryA",
});
Global.rule('[data-layout="Tall"] .dj-summary[data-side="B"]', {
  gridArea: "summaryB",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-transport[data-side="A"]', {
  gridArea: "transportA",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-transport[data-side="B"]', {
  gridArea: "transportB",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-mixer', {
  gridArea: "mixer",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-routing', {
  gridArea: "routing",
  flexWrap: "wrap",
  /* The message line has the rail's left end; the keys wrap in what is left. */
  paddingLeft: "calc(46% + 1em)",
  gap: "0.3em 1em",
});

/* The decks' cards say which is which, so the console's own headings give way. */
Global.rule(
  ':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-console .dj-heading, :is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-filename',
  {
    display: "none",
  },
);
Global.rule(':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-summary', {
  padding: "0.6em 0.7em",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-track', {
  gap: "0.5em",
  marginTop: "0.25em",
});

/* No taller than the title's own line, so the card is as tall as it was without one. */
Global.rule(':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-sleeve', {
  width: "1.5em",
});
Global.rule(
  ':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-track-name',
  {
    fontSize: "1.45em",
  },
);
Global.rule(':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-wave', {
  flex: "none",
  marginTop: "0.4em",
});
Global.rule(
  ':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-wave [role="slider"]',
  {
    flex: "none",
    height: "2.2em",
  },
);

/* The square desk's card is the shortest: its waveform gives the title the room it lacks. */
Global.rule('[data-layout="Square"] .dj-wave [role="slider"]', {
  height: "1.9em",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-facts', {
  margin: "0.4em 0",
  "--lcd-unit": "calc(0.2 * var(--u))",
});
Global.rule(
  ':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-facts > [role="group"]',
  {
    padding: "0.25em 0.5em",
  },
);
Global.rule(':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-preset', {
  paddingTop: "0.4em",
});
Global.rule(
  ':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-console .dj-card',
  {
    padding: "0.6em 0.7em",
  },
);
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-deck-tools', {
  flex: "none",
  gridTemplateColumns: "minmax(0, 1fr) auto",
  gridTemplateAreas: '"jog tempo" "cues cues"',
  gap: "var(--u)",
  padding: "0 0 0.5em",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-jog', {
  gridArea: "jog",
  width: "min(100%, calc(24 * var(--u)))",
});
Global.rule(
  '.dj-desk:is([data-layout="Tall"], [data-layout="Square"])[data-platter="Turntable"] .dj-jog',
  {
    width: "min(100%, calc(29 * var(--u)))",
  },
);

/*
 * A square desk is the shortest for its width, and has no height to spare under the pads
 * for the beat count's switch. It stands in the room beside the platter instead, and the
 * wider platter gives a little of that room up.
 */

/* A tall desk's decks are as narrow, with no width on the line under the pads either. */
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-deck-tools', {
  position: "relative",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-count', {
  position: "absolute",
  top: "0",
  left: "0",
});

/* The platters give a little height up too, so each deck's card can name its track. */
Global.rule('[data-layout="Square"] .dj-jog', {
  width: "min(100%, calc(21 * var(--u)))",
});
Global.rule('.dj-desk[data-layout="Square"][data-platter="Turntable"] .dj-jog', {
  width: "min(100%, calc(23 * var(--u)))",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-tempo', {
  gridArea: "tempo",
});
Global.rule(
  ':is([data-layout="Tall"], [data-layout="Square"]) .dj-tempo > [role="slider"], :is([data-layout="Tall"], [data-layout="Square"]) .dj-level > [role="slider"]',
  {
    width: "calc(6.5 * var(--u))",
  },
);
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-cues', {
  gridArea: "cues",
  maxWidth: "none",
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto",
  gridTemplateAreas: '"pads pads" "heading pfl"',
  alignItems: "center",
  gap: "0.3em",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-pad-heading', {
  gridArea: "heading",
  justifyContent: "flex-start",
  gap: "1em",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-pads', {
  gridArea: "pads",
  gridTemplateColumns: "repeat(8, minmax(0, 1fr))",
  margin: "0",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-pad-row', {
  gridArea: "pfl",
});
Global.rule(
  ':is([data-layout="Tall"], [data-layout="Square"], [data-layout="Low"]) .dj-transport-actions',
  {
    gap: "0.35em",
    paddingTop: "0.5em",
  },
);

/* An upright desk's foot is too short for a key a finger can find. Its Cue and Play stand
   by the platter's lower left, as a disc player's do, in the corner its round leaves. */
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-rounds', {
  gridArea: "jog",
  justifySelf: "start",
  alignSelf: "end",
  display: "flex",
  gap: "calc(0.8 * var(--u))",
  zIndex: "1",
});
Global.rule('[data-layout="Square"] .dj-round', {
  width: "clamp(32px, calc(7.5 * var(--u)), 46px)",
});

/* A tall desk's platter leaves room for one: Cue over Play. */
Global.rule('[data-layout="Tall"] .dj-rounds', {
  flexDirection: "column",
});
Global.rule('[data-layout="Tall"] .dj-deck-tools', {
  "--dj-round": "clamp(28px, calc(7.4 * var(--u)), 34px)",
  /* The beat count's switch stands in the corner over them: on the smallest phone the
     platter's row is no shorter than the switch, its names and the two keys take. */
  gridTemplateRows: "minmax(calc(40px + 2 * var(--dj-round) + 0.8 * var(--u)), auto) auto",
});
Global.rule('[data-layout="Tall"] .dj-round', {
  width: "var(--dj-round)",
});

/* With the two gone from the foot, the Match key is as wide as its legend. */
Global.rule('[data-layout="Tall"] .dj-match', {
  width: "max(50px, calc(11.5 * var(--u)))",
});

/* Across the tall desk a channel's five dials run in a row, A above B. */
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-mix-strips', {
  gridTemplateColumns: "auto minmax(0, 1fr) auto",
  gap: "calc(2 * var(--u))",
  margin: "0 0 0.4em",
});

/* The fifth is the filter's, whose switch has its three names beside it: that column is
   never narrower than the switch, so on the narrowest phone it gives up none of itself to
   the fader standing next to it. The four knobs' columns share what is left. */
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-dials', {
  gridAutoFlow: "column",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr)) minmax(max-content, 1fr)",
  gridAutoColumns: "minmax(0, 1fr)",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-dial-row', {
  gridTemplateColumns: "none",
  justifyItems: "center",
});
Global.rule(':is([data-layout="Tall"], [data-layout="Square"]) .dj-knob', {
  width: "calc(7 * var(--u))",
});

/* The two nudge keys are pressed and held while a mix is ridden: however small the desk's
   unit, each is a key a finger finds, and never less than 24px. */
Global.rule(".dj-nudges", {
  "--dj-nudge-size": "calc(3.2 * var(--u))",
  display: "grid",
  gridTemplateColumns: "repeat(2, max(24px, var(--dj-nudge-size)))",
  gap: "2px",
});
Global.rule('[data-layout="Tall"] .dj-nudges', {
  "--dj-nudge-size": "calc(4.6 * var(--u))",
});

/* A tall desk's tempo column is one fader wide, and the platter beside it has none of its
   width to give. The two keys stand over the fader instead, where the platter's round
   leaves its corner free, and run out to the left of their column over that corner. The
   keyboard reaches them as they are seen: the keys, and then the fader under them. */
Global.rule('[data-layout="Tall"] .dj-tempo', gridReadingOrder);
Global.rule('[data-layout="Tall"] .dj-nudges', {
  order: "-1",
  width: "0",
  justifySelf: "end",
  justifyContent: "end",
});
