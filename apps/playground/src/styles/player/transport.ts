import { Global, When } from "@pleat/core";

/* The Player's transport: one faceplate under the picture. A scrubber across the top;
   then what is playing, with the program memory beside it; then one line of what a hand
   reaches for: the slots, the keys, the display and the controls; and last a thin strip
   for how the unit is dressed. Everything printed takes the panel's ink. */
Global.rule(".player", {
  "--player-dim": "color-mix(in srgb, currentColor 70%, transparent)",
  "--player-line": "color-mix(in srgb, currentColor 22%, transparent)",
  display: "grid",
  gap: "10px",
  /* What the panel shows that changes is in the library's display face; what is printed
     on it, the title apart, is a Legend in its engraving face. */
  font: '500 12px/1.3 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
});
Global.rule(".player-deck", {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto auto",
  alignItems: "center",
  gap: "12px 28px",
});

/* What is playing, across the panel's top line: the sleeve, the title, and at the far
   end the program memory. The title is the largest thing on the panel. */
Global.rule(".player-now", {
  gridColumn: "1 / -1",
  display: "grid",
  gridTemplateColumns: "auto minmax(0, 1fr) auto",
  gridTemplateRows: "auto 1fr",
  gap: "4px 14px",
  minWidth: "0",
});

/* The track's sleeve stands beside everything said about it. */
Global.rule(".player-sleeve", {
  gridRow: "1 / span 2",
  alignSelf: "start",
  width: "84px",
});
Global.rule(".player-now > :not(.player-sleeve)", {
  gridColumn: "2",
});
Global.rule(".player-title", {
  alignSelf: "end",
});
Global.rule(".player-title", {
  font: "700 clamp(20px, 2.3vw, 30px) / 1.1 system-ui, sans-serif",
  letterSpacing: "-0.045em",
});
Global.rule(".player-title, .player-sub", {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
Global.rule(".player-sub", {
  color: "var(--player-dim)",
  fontVariantNumeric: "tabular-nums",
});
/* What plays next, after who the track is by. */
Global.rule(".player-sub > .player-next", {
  marginLeft: "1.2em",
});
Global.rule(".player-sources", {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "6px 8px",
  minWidth: "0",
});

/* Where tracks and presets go in: a disc slot and a cartridge port. */
Global.rule(".player-disc", {
  display: "block",
  width: "220px",
  height: "40px",
});
Global.rule(".player-cart", {
  display: "block",
  width: "200px",
  height: "28px",
});

/* Ten presets to hand, as a synth's program memory, at the end of the top line. */
Global.rule(".player-now > .player-programs", {
  gridColumn: "3",
  gridRow: "1 / span 2",
  alignSelf: "center",
  width: "380px",
  minWidth: "0",
});

/* A key that offers something once, such as a repaired copy of a preset. */
Global.rule(".player-open", {
  position: "relative",
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4em",
  padding: "6px 12px",
  border: "1px solid var(--player-line)",
  borderRadius: "999px",
  fontWeight: "600",
  cursor: "pointer",
  overflow: "hidden",
});
Global.rule(".player-open:hover", {
  borderColor: "currentColor",
});
Global.rule(".player-open:focus-within", {
  outline: "2px solid currentColor",
  outlineOffset: "2px",
});
Global.rule(".player-link", {
  color: "var(--player-dim)",
  textUnderlineOffset: "3px",
});
Global.rule(".player-link:hover", {
  color: "currentColor",
});

/* The transport keys, with Play standing larger than the rest. */
Global.rule(".player-keys", {
  display: "flex",
  alignItems: "center",
  gap: "10px",
});
Global.rule(".player-key", {
  width: "50px",
});
/* On the narrowest phones, six keys a finger can press do not fit on one line. Step, which
   moves the picture by a frame, gives way, and the keys close up; NEXT, PREV, Reset and Play
   stay, each big enough to press. */
Global.rule(".player-keys", { gap: "6px" }, { when: When.media("(max-width: 379px)") });
Global.rule(
  '.player-key[data-key="Step"]',
  { display: "none" },
  { when: When.media("(max-width: 379px)") },
);
Global.rule('.player-key[data-key="Resume"]', {
  width: "70px",
});

/* The rack: the display, then the controls a hand reaches for. */
Global.rule(".player-rack", {
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "flex-end",
  gap: "2px",
});
Global.rule(".player-display", {
  alignSelf: "center",
  marginRight: "10px",
});
Global.rule(".player-dial", {
  display: "grid",
  justifyItems: "center",
  gap: "5px",
  /* A fixed width, so a readout changing length cannot move the controls about. */
  width: "76px",
  fontSize: "11px",
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
  textAlign: "center",
  userSelect: "none",
});
Global.rule(".player-knob", {
  width: "58px",
});
Global.rule(".player-jog", {
  width: "84px",
});
Global.rule('.player-dial[data-dial="scrub"]', {
  width: "92px",
});

/* Tall and narrow, so the jack stands as high as the knobs beside it. */
Global.rule(".player-jack", {
  width: "32px",
});
Global.rule(".player-level", {
  display: "flex",
  alignItems: "flex-start",
  gap: "6px",
});

/* The fader's figures are printed on its left, so it stands clear of the knob before it. */
Global.rule(".player-fader", {
  width: "32px",
  marginLeft: "12px",
});
Global.rule(".player-meters > [data-meter-scale]", {
  width: "14px",
  fontSize: "11px",
});
Global.rule(".player-meters", {
  display: "flex",
  gap: "3px",
  height: "84px",
});
Global.rule(".player-meters > div", {
  width: "8px",
});

/* How the unit is dressed: a key at the bottom edge, and the panel of switches it opens. */
Global.rule(".player-setup", {
  position: "relative",
  display: "flex",
  alignItems: "center",
  gap: "12px",
  paddingTop: "8px",
  borderTop: "1px solid var(--player-line)",
});
Global.rule(".player-setup-key, .player-close", {
  display: "block",
  flex: "none",
  height: "24px",
});
Global.rule(".player-setup-key", {
  position: "relative",
  zIndex: "3",
  width: "72px",
});

Global.rule(".player-close", {
  width: "124px",
  marginLeft: "auto",
});
Global.rule(".player-setup-panel", {
  position: "absolute",
  zIndex: "3",
  left: "0",
  bottom: "calc(100% + 8px)",
  display: "grid",
  gap: "14px",
  width: "min(620px, 100%)",
  padding: "14px 16px",
  border: "1px solid #ffffff14",
  borderRadius: "10px",
  background: "linear-gradient(180deg, #23211e, #171614)",
  boxShadow: "inset 0 1px 1px #ffffff12, 0 10px 28px #000a",
  /* The panel is its own dark plate, so its legends are printed for one. */
  "--surface-ink": "#faedda",
  "--surface-ink-dim": "#b3a795",
});
Global.rule(".player-setup-panel[hidden]", {
  display: "none",
});
/* The library's browse screen. While it is open it is the Player's display: the picture
   above is drawn down to a strip, the panel takes the room, and the screen fills the
   panel above the transport. The waveform and the line that says what is playing are put
   away until it closes; the screen says what is playing itself. */
const browsing = ".player-browser:not([hidden])";
Global.rule(`main:has(${browsing})`, {
  gridTemplateRows: "auto 56px minmax(0, 1fr)",
});
/* The panel takes all the footer has, and the line under it what it needs. */
Global.rule(`footer:has(${browsing})`, {
  gridTemplateRows: "minmax(0, 1fr) auto",
});
Global.rule(`footer > div:has(${browsing}), :has(> .player > ${browsing})`, {
  boxSizing: "border-box",
  height: "100%",
  minHeight: "0",
});
Global.rule(`.player:has(> ${browsing})`, {
  height: "100%",
  minHeight: "0",
  gridTemplateRows: "minmax(0, 1fr)",
  gridAutoRows: "auto",
});
Global.rule(`.player:has(> ${browsing}) > .player-wave, .player:has(> ${browsing}) .player-now`, {
  display: "none",
});
Global.rule(".player-browser", {
  display: "flex",
  flexDirection: "column",
  gap: "12px",
  minWidth: "0",
  /* Where the page scrolls it has this much, and the page scrolls to the transport. */
  minHeight: "340px",
  padding: "14px 16px",
  border: "1px solid #ffffff14",
  borderRadius: "10px",
  background: "linear-gradient(180deg, #23211e, #171614)",
  boxShadow: "inset 0 1px 1px #ffffff12",
  /* The screen is its own dark plate, so its legends are printed for one. */
  "--surface-ink": "#faedda",
  "--surface-ink-dim": "#b3a795",
});
Global.rule(".player-browser[hidden]", {
  display: "none",
});
/* The search, what the library says of it, the keys for what it lists, and the keys for
   the login and for closing. */
Global.rule(".player-browser-bar", {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.5fr) auto 84px 84px",
  alignItems: "end",
  gap: "10px",
});
Global.rule(".player-browser-bar > .player-library-note", {
  paddingBottom: "7px",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
});
Global.rule(".player-browser-key", {
  display: "block",
  flex: "none",
  width: "84px",
  height: "24px",
  marginBottom: "3px",
});
/* The keys for tracks, albums and artists stand together, a little narrower. */
Global.rule(".player-browser-views", {
  display: "flex",
  gap: "6px",
});
Global.rule(".player-browser-views > .player-browser-key", {
  width: "72px",
});
/* Where an album opened, or an artist's albums, stand, and the key back. */
Global.rule(".player-browser-crumbs", {
  display: "flex",
  alignItems: "center",
  gap: "10px",
});
Global.rule(".player-browser-crumb", {
  flex: "1 1 0",
  minWidth: "0",
  margin: "0",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
  fontSize: "12px",
  color: "var(--surface-ink)",
});
Global.rule(".player-browser-crumbs > .player-browser-key", {
  marginBottom: "0",
});
/* The table, and beside it what is known of the track picked in it. */
Global.rule(".player-browser-body", {
  flex: "1 1 0",
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 208px",
  gap: "12px",
  minHeight: "0",
});
Global.rule(".player-browser-picked", {
  display: "flex",
  flexDirection: "column",
  gap: "8px",
  minWidth: "0",
  minHeight: "0",
  padding: "10px 12px",
  border: "1px solid #ffffff10",
  borderRadius: "8px",
  overflow: "hidden",
  color: "var(--surface-ink)",
});
// What is known of the picked track scrolls by where the pane is short; the key under it does not.
Global.rule(".player-browser-facts", {
  flex: "1 1 0",
  display: "flex",
  flexDirection: "column",
  gap: "8px",
  minHeight: "0",
  overflow: "auto",
});
// Its artwork, with its title beside it.
Global.rule(".player-browser-head", {
  flex: "none",
  display: "grid",
  gridTemplateColumns: "72px minmax(0, 1fr)",
  gap: "10px",
  alignItems: "center",
});
Global.rule(".player-browser-title", {
  fontSize: "14px",
  fontWeight: "600",
  lineHeight: "1.25",
  overflowWrap: "anywhere",
});
Global.rule(".player-browser-known", {
  display: "grid",
  gap: "2px",
  minWidth: "0",
  fontSize: "12px",
});
Global.rule(".player-browser-known > span:last-child", {
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
});
Global.rule(".player-browser-load", {
  display: "block",
  flex: "none",
  height: "28px",
  marginTop: "auto",
});
Global.rule(".player-browser-foot", {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: "10px",
});
/* The filters stand in a row under the search, each no wider than it needs. */
/* What is kept of the tracks played: how much, and the keys for its size and to clear it. */
Global.rule(".player-browser-kept", {
  display: "flex",
  alignItems: "flex-end",
  gap: "10px",
});
Global.rule(".player-browser-kept > .player-library-note", {
  flex: "1 1 0",
  minWidth: "0",
  margin: "0",
  paddingBottom: "7px",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
});
Global.rule(".player-browser-filters", {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 220px))",
  gap: "10px 14px",
});
Global.rule(".player-browser-playing", {
  flex: "1 1 0",
  minWidth: "0",
  margin: "0",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
  fontSize: "12px",
  color: "var(--surface-ink)",
});
Global.rule(".player-browser-foot > .player-browser-key", {
  marginBottom: "0",
});
/* On a narrow screen the table has the width, and the picked track is known by its line. */
Global.rule(
  ".player-browser-body",
  { gridTemplateColumns: "minmax(0, 1fr)" },
  { when: When.media("(max-width: 720px)") },
);
Global.rule(
  ".player-browser-picked",
  { display: "none" },
  { when: When.media("(max-width: 720px)") },
);
Global.rule(
  ".player-browser-bar",
  { gridTemplateColumns: "minmax(0, 1fr) auto 84px 84px" },
  { when: When.media("(max-width: 720px)") },
);
Global.rule(
  ".player-browser-bar > .player-library-note",
  { gridColumn: "1 / -1", gridRow: "2", paddingBottom: "0" },
  { when: When.media("(max-width: 720px)") },
);
/* The library's login: where, who and the password on one line, and the key that connects. */
Global.rule(".player-library-login", {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr) 84px",
  alignItems: "end",
  gap: "10px",
});
Global.rule(".player-library-connect", {
  display: "block",
  height: "24px",
  marginBottom: "3px",
});
Global.rule(".player-library-note", {
  margin: "0",
  fontSize: "11px",
  color: "var(--surface-ink-dim)",
});
Global.rule(".player-dress", {
  display: "grid",
  gridTemplateColumns: "56px minmax(0, 1fr)",
  alignItems: "center",
  gap: "12px",
});

/* The empty display's own words, where the waveform will be. */
Global.rule(".player-wave", {
  position: "relative",
  /* Its words stay its own: nothing in here is raised over the picture above the panel. */
  isolation: "isolate",
  zIndex: "0",
});
Global.rule(".player-wave-hint", {
  position: "absolute",
  inset: "0",
  zIndex: "1",
  display: "grid",
  placeItems: "center",
  /* On a narrow panel the words wrap: kept off the edges, and centred line by line. */
  padding: "0 14px",
  textAlign: "center",
  pointerEvents: "none",
  "--surface-ink-dim": "#8d8f8a",
});

/* A link is still a link: printed on the panel like any legend, and underlined. */
Global.rule(".player-link", {
  font: "500 10px/1 ui-sans-serif, system-ui, sans-serif",
  letterSpacing: "0.14em",
  textTransform: "uppercase",
});

/* The panel runs the full width under the picture, with the status line beneath it. */
Global.rule('main:not([data-view="DJ"], [data-view="Rack"]) > footer', {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: "6px",
});
Global.rule('main:not([data-view="DJ"], [data-view="Rack"]) [data-status-line]', {
  justifySelf: "end",
  width: "min(100%, 420px)",
});

/* The Player page fills the screen with the picture taking what the panel leaves. Where
   that would squeeze the picture, the page scrolls and the picture keeps half the screen. */
Global.rule(
  'main:not([data-view="DJ"], [data-view="Rack"])',
  {
    height: "auto",
    minHeight: "100dvh",
    gridTemplateRows: "auto var(--player-picture, 52dvh) auto",
  },
  { when: When.media("(max-width: 1180px), (max-height: 760px)") },
);
