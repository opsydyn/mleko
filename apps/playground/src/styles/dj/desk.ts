import { Global } from "@pleat/core";

/*
 * The desk is one pane: it never scrolls. Every size is a multiple of --u, the unit the
 * session derives from the space the desk is given, or of the type size, itself in units.
 */
Global.rule(".dj-desk", {
  "--dj-ink": "#eeeee9",
  "--dj-muted": "#adb5b4",
  "--dj-edge": "#393e40",
  "--dj-rule": "#363c3e",
  "--dj-a": "#68d8da",
  "--dj-b": "#ffb65f",
  /*
   * What is printed on the desk is the library's Legend, in the desk's own inks, and
   * sized in the desk's unit so that it scales with the desk.
   */
  "--surface-ink": "var(--dj-ink)",
  "--surface-ink-dim": "var(--dj-muted)",
  "--surface-legend-unit": "calc(0.136 * var(--u))",
  "--gap": "calc(1.4 * var(--u))",
  display: "grid",
  gridTemplateRows: "minmax(0, 36fr) minmax(0, 46fr) auto",
  gap: "var(--gap)",
  height: "100%",
  minWidth: "0",
  minHeight: "0",
  color: "var(--dj-ink)",
  font: '500 calc(1.6 * var(--u)) / 1.35 ui-monospace, "SFMono-Regular", Consolas, monospace',
  fontVariantNumeric: "tabular-nums",
});
Global.rule(".dj-desk *, .dj-desk *::before, .dj-desk *::after", {
  boxSizing: "border-box",
});
Global.rule('.dj-desk [data-side="A"]', {
  "--dj-side": "var(--dj-a)",
});
Global.rule('.dj-desk [data-side="B"]', {
  "--dj-side": "var(--dj-b)",
});
Global.rule(".dj-monitors, .dj-console", {
  display: "grid",
  gap: "inherit",
  minWidth: "0",
  minHeight: "0",
  alignItems: "stretch",
});
Global.rule(".dj-monitors", {
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.42fr) minmax(0, 1fr)",
});
Global.rule(".dj-console", {
  gridTemplateColumns: "minmax(0, 1.66fr) minmax(0, 1fr) minmax(0, 1.66fr)",
});
Global.rule(".dj-card", {
  minWidth: "0",
  minHeight: "0",
  border: "1px solid var(--dj-edge)",
  borderRadius: "calc(1.5 * var(--u))",
  background: "linear-gradient(145deg, var(--dj-card, #222729), var(--dj-card-end, #1d2022) 65%)",
  boxShadow: "inset 0 1px 1px #ffffff0b, 0 2px 7px #0002",
});
Global.rule(".dj-heading", {
  display: "flex",
  alignItems: "center",
  gap: "0.65em",
  minWidth: "0",
});
Global.rule(
  ".dj-heading h2, .dj-pad-heading, .dj-level > span, .dj-tempo > span, .dj-dial-row > span, .dj-preset > strong",
  {
    margin: "0",
    /* The words are Legends; these only hold them, at the line height of what they hold. */
    font: "inherit",
    lineHeight: "1",
  },
);

/* The beat lamps, at the far end of the mixer's heading: deck A's row over deck B's. */
Global.rule(".dj-phase", {
  display: "flex",
  alignItems: "center",
  gap: "0.7em",
  marginLeft: "auto",
});
Global.rule(".dj-phase-rows", {
  display: "grid",
  gap: "0.34em",
});
Global.rule(".dj-beats", {
  display: "flex",
  gap: "0.5em",
  fontSize: "0.62em",
});
Global.rule(".dj-beats > span", {
  display: "flex",
});
Global.rule(".dj-badge", {
  display: "inline-grid",
  placeItems: "center",
  minWidth: "1.75em",
  height: "1.6em",
  borderRadius: "4px",
  border: "1px solid color-mix(in srgb, var(--dj-side) 55%, transparent)",
  color: "var(--dj-side)",
  background: "color-mix(in srgb, var(--dj-side) 6%, transparent)",
  fontWeight: "700",
});
Global.rule(".dj-state", {
  marginLeft: "auto",
  color: "var(--dj-muted)",
  whiteSpace: "nowrap",
});
Global.rule(".dj-state, .dj-program .dj-heading h2", {
  display: "inline-flex",
  alignItems: "center",
  gap: "0.45em",
});
Global.rule(".dj-state > :first-child", {
  fontSize: "0.55em",
});
Global.rule(".dj-program .dj-heading h2::before", {
  content: '""',
  borderRadius: "50%",
  width: "0.5em",
  height: "0.5em",
  background: "var(--dj-lamp-off, #7a8383)",
});
Global.rule(".dj-summary", {
  display: "flex",
  flexDirection: "column",
  padding: "1.1em 1.25em",
});

/* The track's sleeve, and beside it what the track is called. */
Global.rule(".dj-track", {
  display: "flex",
  alignItems: "center",
  gap: "0.8em",
  minWidth: "0",
  /* As the title alone did before it: where a card has no room left, this row gives way. */
  minHeight: "0",
  overflow: "hidden",
  margin: "0.45em 0 0.05em",
});
Global.rule(".dj-sleeve", {
  flex: "none",
  width: "4.2em",
});
Global.rule(".dj-track-words", {
  flex: "1",
  minWidth: "0",
});
Global.rule(".dj-track-name", {
  font: "700 2.5em/1.08 system-ui, sans-serif",
  letterSpacing: "-0.055em",
});
Global.rule(".dj-track-name, .dj-filename", {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
Global.rule(".dj-filename", {
  minHeight: "1.4em",
  color: "var(--dj-muted)",
  fontSize: "0.94em",
});
