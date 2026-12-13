import { Global, When } from "@pleat/core";

const compact = When.media("(max-width: 759.98px)");
const wide = When.media("(min-width: 760px)");

Global.rule("*", {
  boxSizing: "border-box",
});
Global.rule(":root", {
  colorScheme: "dark",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  background: "#101113",
  color: "#e8e5dd",
});
Global.rule("body", {
  margin: "0",
  minHeight: "100dvh",
  display: "grid",
  /* minmax, so a wide code example scrolls in its own box and cannot widen the page. */
  gridTemplateColumns: "minmax(0, 1fr)",
});
Global.rule(
  "body",
  {
    gridTemplateColumns: "220px minmax(0, 1fr)",
  },
  { when: wide },
);
Global.rule("nav", {
  padding: "24px 20px",
  borderBottom: "1px solid #24262a",
});
Global.rule(
  "nav",
  {
    borderBottom: "0",
    borderRight: "1px solid #24262a",
  },
  { when: wide },
);
Global.rule("nav ul", {
  listStyle: "none",
  margin: "20px 0 0",
  padding: "0",
  display: "grid",
  gap: "2px",
});
Global.rule("nav a", {
  display: "block",
  padding: "7px 10px",
  borderRadius: "6px",
  color: "#b9b9b0",
  textDecoration: "none",
  fontSize: "14px",
});
Global.rule("nav a:hover", {
  color: "#e8e5dd",
  background: "#1b1d20",
});
Global.rule('nav a[aria-current="page"]', {
  color: "#101113",
  background: "#e8e5dd",
});
Global.rule("nav a.brand", {
  padding: "0 10px",
  font: "600 15px/1 ui-monospace, monospace",
  color: "#e8e5dd",
  background: "none",
});

/* On a phone the links are one row that scrolls sideways, so the page starts near the top. */
Global.rule(
  "nav",
  {
    minWidth: "0",
    padding: "14px 12px 10px",
  },
  { when: compact },
);
Global.rule(
  "nav ul",
  {
    marginTop: "10px",
    display: "flex",
    gap: "4px",
    overflowX: "auto",
    scrollbarWidth: "none",
    scrollSnapType: "x proximity",
  },
  { when: compact },
);
Global.rule(
  "nav li",
  {
    flex: "none",
    scrollSnapAlign: "start",
  },
  { when: compact },
);
Global.rule(
  "nav ul a",
  {
    padding: "10px 12px",
    whiteSpace: "nowrap",
  },
  { when: compact },
);
Global.rule("a:focus-visible", {
  outline: "2px solid #3aa0ff",
  outlineOffset: "2px",
});
Global.rule(".skip", {
  position: "absolute",
  left: "-999px",
});
Global.rule(".skip:focus", {
  left: "12px",
  top: "12px",
  zIndex: "1",
  padding: "8px 12px",
  background: "#e8e5dd",
  color: "#101113",
});
Global.rule("main", {
  padding: "clamp(20px, 4vw, 48px)",
  maxWidth: "1040px",
  width: "100%",
});
Global.rule("main.wide", {
  maxWidth: "1320px",
});
Global.rule("h1", {
  margin: "0 0 10px",
  fontSize: "clamp(28px, 4vw, 40px)",
  letterSpacing: "-0.03em",
});
Global.rule("h2", {
  margin: "36px 0 12px",
  fontSize: "13px",
  fontWeight: "600",
  textTransform: "uppercase",
  letterSpacing: "0.12em",
  color: "#8d8f8a",
});
Global.rule("p", {
  margin: "0 0 24px",
  maxWidth: "62ch",
  lineHeight: "1.55",
  color: "#b9b9b0",
});
Global.rule("pre", {
  margin: "0",
  padding: "18px 20px",
  overflowX: "auto",
  border: "1px solid #2a2c30",
  borderRadius: "14px",
  background: "#17181b",
  font: "13px/1.6 ui-monospace, monospace",
  color: "#d6d3cb",
});

Global.rule("kbd", {
  padding: "1px 6px",
  border: "1px solid #34363b",
  borderRadius: "4px",
  background: "#1e2023",
  font: "12px ui-monospace, monospace",
});
Global.rule("table", {
  borderCollapse: "collapse",
  fontSize: "14px",
  color: "#b9b9b0",
});
Global.rule("th, td", {
  padding: "7px 24px 7px 0",
  textAlign: "left",
  borderBottom: "1px solid #24262a",
});
Global.rule("th", {
  fontWeight: "500",
  color: "#e8e5dd",
});
