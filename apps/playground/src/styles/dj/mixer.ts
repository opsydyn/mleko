import { Global } from "@pleat/core";

Global.rule(".dj-mix-strips", {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1fr)",
  alignItems: "center",
  gap: "calc(0.4 * var(--u))",
  flex: "1",
  minHeight: "0",
  margin: "0.5em 0",
});
Global.rule(".dj-level strong, .dj-cross b", {
  color: "var(--dj-side)",
});

/*
 * Each channel's fader and equaliser light in its deck's colour, so the mixer says whose
 * a control is without a word. What both decks share (the crossfader, the filter's
 * effect) keeps the desk's own accent.
 */
Global.rule(
  'main .dj-desk .dj-mixer .dj-level[data-side], main .dj-desk .dj-mixer .dj-knob[data-side][data-knob-material="Matte"]',
  {
    "--knob-accent": "var(--dj-side)",
  },
);
Global.rule(".dj-dials", {
  display: "grid",
  gap: "calc(0.5 * var(--u))",
});
Global.rule(".dj-dial-row", {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
  alignItems: "center",
  gap: "0.3em",
  textAlign: "center",
});
Global.rule(".dj-dial-row > span", {
  color: "var(--dj-muted)",
});

/* The filter row's caption is the library's slide switch, standing, its colours beside it. */
Global.rule(".dj-colour", {
  justifySelf: "center",
  height: "max(44px, calc(5.5 * var(--u)))",
});
Global.rule(".dj-knob", {
  width: "calc(3.5 * var(--u))",
  justifySelf: "center",
});
Global.rule(".dj-cross", {
  borderTop: "1px solid var(--dj-rule)",
  paddingTop: "0.5em",
  textAlign: "center",
  color: "var(--dj-soft, #d4d9d6)",
  fontSize: "0.86em",
  whiteSpace: "nowrap",
});
Global.rule(".dj-cross-row", {
  display: "flex",
  gap: "0.55em",
  alignItems: "center",
  justifyContent: "center",
  marginBottom: "0.2em",
});
Global.rule(".dj-routing", {
  display: "flex",
  justifyContent: "flex-end",
  alignItems: "center",
  /* As tall as the message line that shares the rail, whatever the keys come to. */
  minHeight: "24px",
  gap: "1em",
  color: "var(--dj-muted)",
  whiteSpace: "nowrap",
});
