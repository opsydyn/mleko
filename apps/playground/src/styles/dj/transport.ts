import { Global, When } from "@pleat/core";

const forcedColours = When.media("(forced-colors: active)");

/* A turntable's platter takes the room a real one does. */
Global.rule('.dj-desk[data-layout="Wide"][data-platter="Turntable"] .dj-deck-tools', {
  gridTemplateColumns: "minmax(0, 1.75fr) minmax(calc(7 * var(--u)), 0.35fr) minmax(0, 0.85fr)",
  gap: "var(--u)",
});
Global.rule('.dj-desk[data-platter="Turntable"] .dj-jog', {
  width: "min(100%, calc(31 * var(--u)))",
});

/* The setup key, and the panel it opens over the desk's corner. */
Global.rule(".dj-setup", {
  position: "relative",
  flex: "none",
});

/* Behind the panel and over everything else: a press on it is a press outside the panel. */
Global.rule(".dj-setup-away", {
  position: "fixed",
  inset: "0",
  zIndex: "2",
});
Global.rule(".dj-setup-key", {
  position: "relative",
  zIndex: "3",
  display: "block",
  width: "max(64px, calc(9 * var(--u)))",
  height: "max(22px, calc(3.8 * var(--u)))",
});
Global.rule(".dj-setup-panel", {
  position: "absolute",
  zIndex: "3",
  right: "0",
  bottom: "calc(100% + 0.7em)",
  display: "grid",
  gap: "0.7em",
  padding: "1em 1.1em",
  border: "1px solid #ffffff14",
  borderRadius: "10px",
  background: "linear-gradient(180deg, #23211e, #171614)",
  boxShadow: "inset 0 1px 1px #ffffff12, 0 10px 28px #000a",
});
Global.rule(".dj-setup-panel[hidden]", {
  display: "none",
});
Global.rule(".dj-platter-switch", {
  width: "max(204px, calc(28 * var(--u)))",
});
Global.rule(".dj-tempo, .dj-level", {
  alignSelf: "center",
  display: "grid",
  justifyItems: "center",
  alignContent: "center",
  gap: "0.38em",
  color: "var(--dj-muted)",
});
Global.rule('.dj-tempo > [role="slider"], .dj-level > [role="slider"]', {
  width: "calc(4 * var(--u))",
});
Global.rule(".dj-cues", {
  minWidth: "0",
  maxWidth: "calc(21 * var(--u))",
  width: "100%",
  justifySelf: "center",
});
Global.rule(".dj-pad-heading", {
  display: "flex",
  /* Centred, not on a baseline: the Clear key prints its legend inside its own box. */
  alignItems: "center",
  justifyContent: "space-between",
  color: "#d5d9d5",
  whiteSpace: "nowrap",
});
Global.rule(".dj-clear", {
  display: "block",
  width: "calc(8 * var(--u))",
  height: "max(15px, calc(3.6 * var(--u)))",
});
Global.rule(".dj-pads", {
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  gap: "calc(0.4 * var(--u))",
  margin: "0.45em 0 0.65em",
});
Global.rule(".dj-pad", {
  position: "relative",
  minWidth: "0",
});

/* A pad's number is printed on its rubber: faint on a dark pad, and dark on a lit one,
   where the light comes through round it. */
Global.rule(".dj-pad > span", {
  position: "absolute",
  bottom: "10%",
  left: "17%",
  color: "#8b918c",
  fontSize: "0.72em",
  lineHeight: "1",
  fontWeight: "750",
  textShadow: "0 1px 2px #000",
  pointerEvents: "none",
});
Global.rule(".dj-pad[data-set] > span", {
  color: "#14171a",
  textShadow: "0 1px 0 rgb(255 255 255 / 0.35)",
});

/* With colours forced the number is in the pad's own: drawn as given, since the plate a
   browser lays behind forced text would cut the pad's edge. */
Global.rule(
  ".dj-pad > span",
  {
    forcedColorAdjust: "none",
    color: "ButtonText",
    textShadow: "none",
  },
  { when: forcedColours },
);
Global.rule(
  ".dj-pad[data-set] > span",
  {
    color: "HighlightText",
    textShadow: "none",
  },
  { when: forcedColours },
);

/* Under the pads: the headphone cue, then the beat grid's two controls. */
Global.rule(".dj-pad-row", {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "start",
  gap: "calc(0.8 * var(--u))",
});

/* The beat count's switch, with its three counts printed under it. */
Global.rule(".dj-count", {
  display: "block",
  width: "max(68px, calc(8.5 * var(--u)))",
  letterSpacing: "0",
});
Global.rule(".dj-pfl, .dj-downbeat", {
  display: "block",
  width: "calc(9 * var(--u))",
  height: "max(15px, calc(3.6 * var(--u)))",
});
Global.rule(".dj-transport-actions", {
  display: "flex",
  alignItems: "center",
  gap: "0.55em",
  borderTop: "1px solid var(--dj-rule)",
  paddingTop: "0.75em",
});

/* The deck's disc slot takes what the row has left, out at its end. */
Global.rule(".dj-disc", {
  display: "block",
  flex: "1 1 0",
  minWidth: "0",
  maxWidth: "calc(18 * var(--u))",
  height: "max(15px, calc(4 * var(--u)))",
  marginLeft: "auto",
});

/* A deck's Cue and Play: the two big round buttons under the player's thumb. In the row
   at the card's foot they stand as two of its keys. */
Global.rule(".dj-rounds", {
  display: "contents",
});
Global.rule(".dj-round", {
  display: "block",
  flex: "none",
  width: "calc(4.8 * var(--u))",
});
Global.rule(".dj-match", {
  display: "block",
  flex: "none",
  width: "calc(10 * var(--u))",
  height: "max(15px, calc(4 * var(--u)))",
});
