import { Global, When } from "@pleat/core";

const forcedColours = When.media("(forced-colors: active)");

/* The Program's two keys, square enough to sit in its heading. */
Global.rule(".dj-screen-key", {
  display: "block",
  flex: "none",
  width: "calc(4.8 * var(--u))",
  height: "max(15px, calc(3.6 * var(--u)))",
});

/* The picture fills the card, whatever shape the desk leaves it. */
Global.rule("#dj-program-slot", {
  position: "relative",
  minHeight: "0",
  minWidth: "0",
  alignSelf: "stretch",
  width: "100%",
  background: "var(--dj-stage, #050606)",
});
Global.rule("#dj-program-slot > canvas", {
  position: "absolute",
  inset: "0",
  width: "100%",
  height: "100%",
});
Global.rule("#dj-program-slot:fullscreen", {
  height: "100%",
});

/* The screen's glass lies over the picture's cell of the card, and under nothing: the
   picture is lifted to a layer of its own, and the glass is laid in that layer after it. */
Global.rule(".dj-program", {
  position: "relative",
});
Global.rule("#dj-program-slot, .dj-glass", {
  gridArea: "2 / 1",
});
Global.rule(".dj-glass", {
  position: "absolute",
  inset: "0",
  zIndex: "1",
  pointerEvents: "none",
});
Global.rule(".dj-console .dj-card", {
  padding: "1.05em 1.15em",
  display: "flex",
  flexDirection: "column",
});
Global.rule(".dj-console .dj-heading", {
  paddingBottom: "0.7em",
  borderBottom: "1px solid var(--dj-rule)",
});
Global.rule(".dj-transport", {
  background:
    "repeating-linear-gradient(0deg, #ffffff02 0 1px, transparent 1px 3px), linear-gradient(180deg, var(--dj-transport, #303537), var(--dj-transport-end, #24282b))",
});
Global.rule(".dj-deck-tools", {
  flex: "1",
  minHeight: "0",
  display: "grid",
  gridTemplateColumns: "minmax(0, 1.38fr) minmax(calc(7 * var(--u)), 0.35fr) minmax(0, 1fr)",
  gap: "calc(1.5 * var(--u))",
  alignItems: "center",
  padding: "0.8em 0",
});
Global.rule(".dj-jog", {
  /* The rim lights in its deck's colour. */
  "--knob-accent": "var(--dj-side)",
  width: "min(100%, calc(27 * var(--u)))",
  justifySelf: "center",
  filter: "drop-shadow(0 0.6em 0.4em #0008)",
});

/* With colours forced the wheel is two rings on the ground, and throws no shadow. */
Global.rule(
  ".dj-jog",
  {
    filter: "none",
  },
  { when: forcedColours },
);
