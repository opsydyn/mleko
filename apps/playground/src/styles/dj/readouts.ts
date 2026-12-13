import { Global } from "@pleat/core";

/* Hardware controls retain a numeric reading while adjusted with a mouse, touch or keys. */
Global.rule(
  '.dj-knob [role="slider"]:is(:hover, :focus-visible, [data-pressed])::after, .dj-level [role="slider"]:is(:hover, :focus-visible, [data-pressed])::after, .dj-cross-row [role="slider"]:is(:hover, :focus-visible, [data-pressed])::after',
  {
    content: "attr(aria-valuetext)",
    position: "absolute",
    bottom: "calc(100% + 3px)",
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: "3",
    padding: "3px 5px",
    background: "#101414",
    border: "1px solid var(--dj-edge)",
    borderRadius: "3px",
    color: "var(--dj-ink)",
    font: "600 11px/1.2 ui-monospace, monospace",
    whiteSpace: "nowrap",
    pointerEvents: "none",
  },
);
