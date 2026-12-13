import { Global } from "@pleat/core";

/*
 * The Mleko theme: the brand's near-black for the desk, cream for deck A and its ink,
 * orange for deck B and for what the two decks share that is lit. A channel's own
 * controls light in its deck's colour, and playing is green. Hot cue pads keep their colours,
 * so cues stay told apart, and the meters keep theirs, so a level still reads as safe.
 */
Global.rule('main[data-skin="Mleko"] .dj-desk', {
  "--dj-ink": "#faedda",
  "--dj-muted": "#b3a795",
  "--dj-soft": "#e8dbc7",
  "--dj-edge": "#2f2721",
  "--dj-rule": "#2b231d",
  "--dj-a": "#faedda",
  "--dj-b": "#ff5500",
  "--dj-card": "#17130f",
  "--dj-card-end": "#100d0b",
  "--dj-well": "#0b0908",
  "--dj-screen": "#050403",
  "--dj-screen-head": "#100d0b",
  "--dj-stage": "#050403",
  "--dj-transport": "#1f1914",
  "--dj-transport-end": "#13100d",
  "--dj-lamp-off": "#5f554b",
  "--dj-live": "#ff5500",
  "--dj-live-ink": "#ffc2a0",
  "--dj-live-edge": "#b23f00",
  "--dj-live-bg": "#3b1a08",
  "--dj-nudge": "#ff5500",
  /* The mixer's own lights, the crossfader and tempo, are orange too. */
  "--knob-accent": "#ff5500",
  /* Disco: the picture on the brand's black, its bar and dock in the desk's warm blacks. */
  "--disco-ground": "#050403",
  "--disco-shade": "#050403b3",
  "--disco-divider": "#faedda57",
  "--disco-edge": "#faedda33",
  "--disco-button": "#17130fec",
  "--disco-ink": "#faedda",
  "--disco-dock": "#241c15f2",
  "--disco-dock-mid": "#100d0bf2",
  "--disco-dock-end": "#2a170bf5",
  "--disco-soft": "#b3a795",
  "--disco-rule": "#faedda24",
});

/* The filter knobs keep their own material, in the brand's orange rather than blue. */
Global.rule('main[data-skin="Mleko"] .dj-desk [data-knob-material="Signal"]', {
  "--knob-body-lit": "#ff8a4c",
  "--knob-body-shade": "#7a2500",
  "--knob-face": "linear-gradient(180deg, #ff7a33, #c43f00)",
  "--knob-accent": "#ff5500",
});
