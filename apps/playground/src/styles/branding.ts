import { Global, When } from "@pleat/core";

/* The wordmark is the theme's switch: no chrome of its own, only a focus ring. */
Global.rule("#skin-toggle", {
  display: "block",
  padding: "0",
  border: "0",
  borderRadius: "6px",
  background: "none",
  font: "inherit",
  cursor: "pointer",
});
Global.rule("#skin-toggle:focus-visible", {
  outline: "2px solid #ff5500",
  outlineOffset: "4px",
});
Global.rule(
  "#skin-toggle img",
  {
    transition: "transform 120ms ease-out",
  },
  { when: When.motionSafe },
);
Global.rule(
  "#skin-toggle:hover img",
  {
    transform: "rotate(-2deg) scale(1.03)",
  },
  { when: When.motionSafe },
);

/* The Mleko theme: the brand's near-black ground, cream type and a single orange. */
Global.rule('html:has(main[data-skin="Mleko"])', {
  background: "#090807",
});
Global.rule('main[data-skin="Mleko"]', {
  background: "#090807",
  color: "#faedda",
});
Global.rule('main[data-skin="Mleko"] header span', {
  color: "#b3a795",
});

/* Knobs dressed in the plain Matte material light orange, not their default blue. */
Global.rule('main[data-skin="Mleko"] [data-knob-material="Matte"]', {
  "--knob-accent": "#ff5500",
});
Global.rule('main[data-skin="Mleko"] canvas', {
  background: "#050403",
});
Global.rule('main[data-skin="Mleko"] #view-controls div', {
  borderColor: "#3a3029",
});
Global.rule('main[data-skin="Mleko"] #view-controls button', {
  color: "#c9bca8",
});
Global.rule('main[data-skin="Mleko"] #view-controls button[aria-pressed="true"]', {
  background: "#2b231d",
  color: "#faedda",
});
Global.rule('main[data-skin="Mleko"] #view-controls #demo', {
  background: "#ff5500",
  color: "#090807",
});
Global.rule('main[data-skin="Mleko"] #view-controls #demo[data-demo="running"]', {
  background: "#faedda",
});
Global.rule('main[data-skin="Mleko"][data-view="DJ"] > header', {
  borderBottomColor: "#2b231d",
});
