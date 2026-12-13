import { Global, When } from "@pleat/core";

const narrow = When.media("(max-width: 660px)");

/* The live Program stays mounted at the same slot while the audience surface expands. */
Global.rule(
  'main[data-disco] > :not(#dj-desk), main[data-disco] :is(.dj-summary, .dj-console, .dj-routing), main[data-disco] .dj-program > .dj-heading, main[data-disco="hidden"] :is(.disco-brand, .disco-back, #disco-dock)',
  {
    display: "none",
  },
);
Global.rule("main[data-disco] .dj-program", {
  position: "fixed",
  inset: "0",
  zIndex: "10",
  display: "block",
  width: "100%",
  height: "100%",
  border: "0",
  borderRadius: "0",
  background: "var(--disco-ground, #050706)",
});
Global.rule("main[data-disco] #dj-program-slot", {
  width: "100%",
  height: "100%",
  maxHeight: "none",
  aspectRatio: "auto",
});
Global.rule(".disco-overlay", {
  position: "absolute",
  inset: "0",
  zIndex: "2",
  pointerEvents: "none",
  font: "500 15px/1.3 system-ui, sans-serif",
});
Global.rule(".disco-bar", {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: "8px",
  padding:
    "max(16px, env(safe-area-inset-top)) max(clamp(16px, 3vw, 48px), env(safe-area-inset-right))",
  background: "linear-gradient(var(--disco-shade, #050706ab), transparent)",
});
Global.rule('main[data-disco="hidden"] .disco-bar', {
  background: "transparent",
});
Global.rule(".disco-brand", {
  marginRight: "auto",
  display: "flex",
  alignItems: "center",
  gap: "12px",
  textShadow: "0 1px 8px black",
});
Global.rule(".disco-brand img", {
  display: "block",
  height: "22px",
  filter: "drop-shadow(0 1px 6px black)",
});
Global.rule(".disco-brand span", {
  borderLeft: "1px solid var(--disco-divider, #ffffff57)",
  paddingLeft: "12px",
  fontSize: "13px",
});
Global.rule(".disco-bar > :is(.disco-back, #disco-toggle)", {
  pointerEvents: "auto",
  display: "block",
  height: "44px",
});
Global.rule(".disco-back", {
  width: "96px",
});
Global.rule("#disco-toggle", {
  width: "150px",
});
Global.rule("#disco-dock", {
  pointerEvents: "auto",
  position: "absolute",
  bottom: "max(24px, env(safe-area-inset-bottom))",
  left: "50%",
  transform: "translateX(-50%)",
  width: "min(884px, calc(100% - 44px))",
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(194px, 0.87fr) minmax(0, 1fr)",
  alignItems: "center",
  gap: "24px",
  padding: "16px 21px",
  border: "1px solid var(--disco-edge, #ffffff38)",
  borderRadius: "14px",
  background:
    "linear-gradient( 115deg, var(--disco-dock, #202625f2), var(--disco-dock-mid, #111514f2) 55%, var(--disco-dock-end, #211f1cf5) )",
  boxShadow: "0 8px 32px #0009",
});
Global.rule(".disco-deck", {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  minWidth: "0",
});
Global.rule('.disco-deck[data-side="B"]', {
  flexDirection: "row-reverse",
});
Global.rule(".disco-deck .disco-play", {
  flex: "none",
  display: "block",
  width: "64px",
  height: "44px",
});
Global.rule(".disco-track", {
  minWidth: "0",
});
Global.rule(".disco-track strong", {
  display: "block",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
});
Global.rule(".disco-track small, .disco-balance", {
  font: "11px/1.5 ui-monospace, monospace",
  color: "var(--disco-soft, #c1c5c0)",
});
Global.rule(".disco-mix", {
  borderInline: "1px solid var(--disco-rule, #ffffff22)",
  padding: "0 10px",
});
Global.rule(".disco-balance", {
  display: "flex",
  justifyContent: "space-between",
});
Global.rule(".disco-mix .dj-cross-row", {
  margin: "0",
});
Global.rule(".disco-mix b", {
  color: "var(--dj-side)",
});
Global.rule(
  ".disco-brand span",
  {
    display: "none",
  },
  { when: narrow },
);
Global.rule(
  "#disco-dock",
  {
    width: "calc(100% - 20px)",
    bottom: "max(12px, env(safe-area-inset-bottom))",
    padding: "12px",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "10px",
  },
  { when: narrow },
);
Global.rule(
  ".disco-mix",
  {
    gridColumn: "1/-1",
    gridRow: "2",
    padding: "8px 0 0",
    border: "0",
    borderTop: "1px solid var(--disco-rule, #ffffff25)",
  },
  { when: narrow },
);
Global.rule(
  ".disco-deck",
  {
    gap: "6px",
  },
  { when: narrow },
);

/* Storage refused the choice, so it lasts this visit only. */
Global.rule(".dj-platter-unkept", {
  fontSize: "0.85em",
  letterSpacing: "0",
  textTransform: "none",
});
