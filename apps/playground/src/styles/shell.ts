import { Global, When } from "@pleat/core";

const loading = Global.keyframes("demo-loading", { to: { opacity: 0.35 } });
const forcedColours = When.media("(forced-colors: active)");
Global.rule("*", {
  boxSizing: "border-box",
});
Global.rule(":root", {
  colorScheme: "dark",
  /* The library's display face: the page says what the instrument is doing. */
  fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
  background: "#151719",
  color: "#e8e5dd",
});
Global.rule("body", {
  margin: "0",
});

/* The page runs to the screen's edges (viewport-fit=cover), so its margin on each side is
   its own or the screen's safe area, whichever is more: nothing sits under a notch, a
   rounded corner or the home bar, on a phone held either way or installed full screen. */
Global.rule("main", {
  "--page-pad": "clamp(12px, 3vw, 36px)",
  display: "grid",
  height: "100dvh",
  gridTemplateRows: "auto minmax(0, 1fr) auto",
  padding:
    "max(var(--page-pad), env(safe-area-inset-top, 0px)) max(var(--page-pad), env(safe-area-inset-right, 0px)) max(var(--page-pad), env(safe-area-inset-bottom, 0px)) max(var(--page-pad), env(safe-area-inset-left, 0px))",
  gap: "16px",
});
Global.rule("header, footer", {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "10px",
  flexWrap: "wrap",
});
Global.rule("h1", {
  margin: "0",
  font: "750 clamp(32px, 5vw, 58px)/1 system-ui",
  letterSpacing: "-0.07em",
});

/* The wordmark stands where the name's letters did, about as tall as their capitals. */
Global.rule("h1 img", {
  display: "block",
  height: "0.82em",
  width: "auto",
});
Global.rule("header span", {
  color: "#b9b9b0",
  fontSize: "0.8rem",
});
Global.rule("canvas", {
  display: "block",
  width: "100%",
  height: "100%",
  background: "#070809",
  /* The picture always sits above the controls, wherever a harness places it. */
  position: "relative",
  zIndex: "1",
});

/* The wordmark is cream, drawn for a dark ground. Where the user's colours make the page
   a light one, it keeps a plate of the ground it was drawn for. */
Global.rule(
  "h1 img",
  {
    forcedColorAdjust: "none",
    boxSizing: "content-box",
    padding: "0.1em 0.16em",
    borderRadius: "0.1em",
    background: "#151719",
  },
  { when: forcedColours },
);
Global.rule("header span", {
  overflowWrap: "anywhere",
});

/* The message line is the library's display; the page only says what it is lit in. */
Global.rule("[data-status-line]", {
  "--status-ink": "#e6dcc8",
});
Global.rule("#view-controls", {
  marginInlineStart: "auto",
});

/* What is playing takes the room between the wordmark and the view buttons, on one line.
   A long mix is cut short there rather than pushing the buttons onto a line of their own,
   and the header keeps its height as the mix changes. The whole of it is still the
   line's text, for anything reading the page; the panel and the desk name it in full. */
Global.rule("header h1, #view-controls", {
  flex: "none",
});
Global.rule("#now-playing", {
  flex: "1 1 0",
  minWidth: "0",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
});
Global.rule("#view-controls div", {
  display: "flex",
  gap: "3px",
  padding: "3px",
  border: "1px solid #494e50",
  borderRadius: "7px",
});
Global.rule("#view-controls button", {
  cursor: "pointer",
  padding: "7px 13px",
  border: "0",
  borderRadius: "4px",
  background: "transparent",
  color: "#b6bdbb",
  font: "600 14px system-ui",
});

// Keep the hotspot on the arrow tip. Use the system hand in forced colours.
Global.rule(
  "#view-controls button",
  { cursor: 'url("/vinyl.svg") 2 2, pointer' },
  { when: When.media("(hover: hover) and (pointer: fine) and (forced-colors: none)") },
);

/* The buttons are icons, sized by the button's type so the compact desk shrinks them too. */
Global.rule("#view-controls button svg", {
  display: "block",
  width: "1.45em",
  height: "1.45em",
});

/* With no words to say so, the demo's icon breathes while its tracks load. */
Global.rule(
  '#view-controls #demo[data-demo="loading"] svg',
  {
    animation: `${loading} 0.8s ease-in-out infinite alternate`,
  },
  { when: When.motionSafe },
);
Global.rule('#view-controls button[aria-pressed="true"]', {
  background: "#393f42",
  color: "#fff",
});
Global.rule("#view-controls #demo", {
  background: "#f4cc56",
  color: "#16181a",
});

/* With colours forced a key's own ground goes, and with it the only sign of which view is
   chosen: that key takes the highlight, and the demo's key keeps an edge of its own. */
Global.rule(
  '#view-controls button[aria-pressed="true"]',
  {
    forcedColorAdjust: "none",
    background: "Highlight",
    color: "HighlightText",
  },
  { when: forcedColours },
);
Global.rule(
  "#view-controls #demo",
  {
    border: "1px solid ButtonText",
  },
  { when: forcedColours },
);
Global.rule('#view-controls #demo[data-demo="loading"]', {
  opacity: "0.7",
});
Global.rule('#view-controls #demo[data-demo="running"]', {
  background: "#ff6265",
});
Global.rule("#dj-desk, #dj-player-output, #rack-view", {
  display: "none",
});

/* On a small screen the Rack view is taller than the window: its screens over its rack,
 * and the page scrolls. */
Global.rule('main[data-view="Rack"]', {
  height: "auto",
  minHeight: "100dvh",
  gridTemplateRows: "auto auto",
});
Global.rule('main[data-view="Rack"] > #rack-view', {
  display: "block",
  minWidth: "0",
});

/* On the narrowest phones the window's margin goes to the rack too, all but 4px of it:
 * the rack gives its own up first, and is as wide at 320 as it is at 360. */
Global.rule(
  'main[data-view="Rack"] > #rack-view',
  {
    marginInline: "max(-8px, calc((100vw - 336px) / 2))",
  },
  { when: When.media("(max-width: 336px)") },
);

/* On a desktop it is one pane of glass, as the desk is: the page is the window's height
 * and never scrolls, and the view lays itself out in the room it is given, measured as a
 * container so the rack can take its width from the height. */
Global.rule(
  'main[data-view="Rack"]',
  {
    height: "100dvh",
    minHeight: "0",
    overflow: "hidden",
    position: "relative",
    gridTemplateRows: "auto minmax(0, 1fr)",
    "--page-pad": "clamp(8px, 1.2vw, 20px)",
    gap: "clamp(6px, 1vh, 12px)",
  },
  { when: When.media("(min-width: 1100px) and (min-height: 640px)") },
);
Global.rule(
  'main[data-view="Rack"] > #rack-view',
  {
    minHeight: "0",
    containerType: "size",
  },
  { when: When.media("(min-width: 1100px) and (min-height: 640px)") },
);
Global.rule(
  'main[data-view="Rack"] > canvas, main[data-view="Rack"] #controls, main[data-view="Rack"] #deck-a-controls-label',
  {
    display: "none",
  },
);

/* The Rack has a status line of its own, which says what the page's says: the page's is
   put away there, and its foot with it unless it has a key to show. */
Global.rule(
  'main[data-view="Rack"] > footer > [data-status-line], main[data-view="Rack"] > footer:not(:has(.player-open))',
  {
    display: "none",
  },
);

/* The DJ desk is one pane of glass: the page is the height of the screen and never scrolls. */
Global.rule('main[data-view="DJ"]', {
  height: "100dvh",
  overflow: "hidden",
  position: "relative",
  gridTemplateRows: "auto minmax(0, 1fr)",
  "--page-pad": "clamp(8px, 1.2vw, 20px)",
  gap: "clamp(6px, 1vh, 12px)",
});

/*
 * The message line shares the desk's bottom rail with the keys at its other end, so the
 * desk gets the row a line of its own would take. It does so on every layout: the desk
 * picks its layout from the room it has, so that room must not depend on the layout.
 */
Global.rule('main[data-view="DJ"] > footer', {
  position: "absolute",
  zIndex: "2",
  /* At the page's own margin, which is the screen's safe area where that is more. */
  left: "max(var(--page-pad), env(safe-area-inset-left, 0px))",
  bottom: "max(var(--page-pad), env(safe-area-inset-bottom, 0px))",
  width: "min(46%, 560px)",
});
Global.rule('main[data-view="DJ"] [data-status-line]', {
  flex: "1",
});
Global.rule(
  'main[data-view="DJ"] > canvas, main[data-program="mixed"] > canvas, main[data-view="DJ"] #controls',
  {
    display: "none",
  },
);
Global.rule(
  'main[data-view="DJ"] > #dj-desk, main[data-view="Player"][data-program="mixed"] > #dj-player-output',
  {
    display: "block",
    minHeight: "0",
  },
);
Global.rule('main[data-view="DJ"] > #dj-desk', {
  minWidth: "0",
});

/* The desk's unit, until the session has measured the space. */
Global.rule("#dj-desk", {
  "--u": "8px",
});
Global.rule("#dj-player-output canvas:fullscreen, #dj-program-slot canvas:fullscreen", {
  width: "100vw",
  height: "100vh",
});
Global.rule('main[data-view="DJ"] > header', {
  borderBottom: "1px solid #383c3f",
  paddingBlockEnd: "clamp(4px, 0.9vh, 10px)",
  flexWrap: "nowrap",
});
Global.rule('main[data-view="DJ"] > header h1', {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  font: "700 clamp(18px, 3.2vh, 28px) / 1 system-ui",
  letterSpacing: "-0.06em",
});

/* The desk's header is compact, so its wordmark stands as tall as the view buttons. */
Global.rule('main[data-view="DJ"] > header h1 img', {
  height: "1.05em",
});
Global.rule('main[data-view="DJ"] #view-controls button', {
  padding: "clamp(3px, 0.8vh, 7px) clamp(8px, 1.2vw, 13px)",
  fontSize: "clamp(11px, 1.9vh, 14px)",
});
Global.rule('main[data-view="DJ"] #now-playing', {
  display: "none",
});
Global.rule("#deck-a-controls-label", {
  display: "none",
});

/* While the DJ desk's program runs, the Player's panel is deck A's: said as a unit's own
   badge would say it, small capitals over the panel, not as a page's heading. */
Global.rule('main[data-view="Player"][data-program] #deck-a-controls-label', {
  display: "block",
  width: "100%",
  paddingLeft: "2px",
  color: "#8d8f8a",
  font: "600 10px/1 ui-sans-serif, system-ui, sans-serif",
  letterSpacing: "0.16em",
  textTransform: "uppercase",
});
