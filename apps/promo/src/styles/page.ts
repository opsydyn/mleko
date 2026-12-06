import { Global, Style, Var, When } from "@pleat/core";
import { cssClass } from "@pleat/ui";

import { accent, dim, ground, ink, medium, mono, palette, rule, sans, wide } from "./tokens.ts";

// The page's own styles. Pleat renders one class per declaration, so a page's markup
// carries exactly the rules it uses, and layouts/Page.astro puts those in its head.

Global.rule("*, *::before, *::after", { boxSizing: "border-box" });
Global.rule(":root", { colorScheme: "dark" });
Global.rule("body", {
  margin: "0",
  background: ground,
  color: ink,
  fontFamily: sans,
  lineHeight: "1.5",
  WebkitFontSmoothing: "antialiased",
});
Global.rule("a", { color: "inherit" });
Global.rule(":focus-visible", { outline: `2px solid ${palette.orange}`, outlineOffset: "3px" });
Global.rule("html", { scrollBehavior: "smooth" }, { when: When.motionSafe });

// A style and what it becomes under each condition.
const make = (
  base: Parameters<typeof Style.make>[0],
  ...conditions: ReadonlyArray<(self: Style.Style) => Style.Style>
) => conditions.reduce((style, condition) => condition(style), Style.make(base));
const upTo = (width: string) => When.maxWidth(width);
const from = (width: string) => When.minWidth(width);
const gutter = "clamp(18px, 5vw, 56px)";
const column = { width: "100%", maxWidth: "1180px", marginInline: "auto", paddingInline: gutter };

const styles = {
  skip: make(
    { position: "absolute", left: "-999px", top: "12px", padding: "8px 12px" },
    Style.when(When.focus, {
      left: "12px",
      zIndex: "2",
      background: ink,
      color: ground,
    }),
  ),
  header: make({
    ...column,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "16px",
    paddingBlock: "18px",
  }),
  wordmark: make({ display: "block", height: "34px", width: "auto" }),
  headerEnd: make({ display: "flex", alignItems: "center", gap: "18px" }),
  // On a phone the readout gives its room to the button.
  readout: make({}, Style.when(upTo(medium), { display: "none" })),

  hero: make(
    {
      ...column,
      display: "grid",
      gap: "36px",
      alignItems: "center",
      paddingBlock: "clamp(28px, 6vw, 72px)",
    },
    Style.when(from(wide), { gridTemplateColumns: "minmax(0, 5fr) minmax(0, 6fr)" }),
  ),
  eyebrow: make({
    margin: "0 0 14px",
    fontFamily: mono,
    fontSize: "12px",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    color: accent,
  }),
  headline: make({
    margin: "0",
    fontSize: "clamp(38px, 6.4vw, 76px)",
    fontWeight: "800",
    fontStyle: "italic",
    lineHeight: "0.98",
    letterSpacing: "-0.035em",
    textWrap: "balance",
  }),
  dot: make({ color: accent }),
  lede: make({
    margin: "22px 0 0",
    maxWidth: "46ch",
    fontSize: "clamp(16px, 1.6vw, 19px)",
    color: dim,
  }),
  actions: make({ display: "flex", flexWrap: "wrap", gap: "12px", marginTop: "28px" }),
  note: make({ margin: "16px 0 0", fontFamily: mono, fontSize: "12px", color: dim }),
  shot: make({
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "16 / 10",
    objectFit: "cover",
    border: `1px solid ${palette.orange}`,
    borderRadius: "6px",
    background: "#050505",
  }),

  // One edge, written as longhands: a shorthand for the edge and one for the colour overlap,
  // and Pleat would then order them by property, not as written.
  band: make({ borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: rule }),
  section: make({ ...column, paddingBlock: "clamp(40px, 7vw, 88px)" }),
  title: make({
    margin: "0",
    fontSize: "clamp(26px, 3.6vw, 42px)",
    fontWeight: "800",
    letterSpacing: "-0.03em",
    lineHeight: "1.05",
  }),
  intro: make({ margin: "12px 0 0", maxWidth: "58ch", color: dim }),

  desk: make(
    { display: "grid", gap: "16px", marginTop: "32px", alignItems: "stretch" },
    Style.when(from(medium), { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }),
    Style.when(from(wide), { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }),
  ),

  features: make(
    { display: "grid", gap: "28px", marginTop: "36px", padding: "0", listStyle: "none" },
    Style.when(from(medium), { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }),
    Style.when(from(wide), { gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }),
  ),
  mark: make({ display: "block", width: "56px", height: "56px" }),
  featureTitle: make({ margin: "16px 0 6px", fontSize: "18px", fontWeight: "700" }),
  featureText: make({ margin: "0", color: dim, fontSize: "15px" }),

  split: make(
    { display: "grid", gap: "32px" },
    Style.when(from(wide), { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }),
  ),
  list: make({
    margin: "16px 0 0",
    padding: "0",
    listStyle: "none",
    fontFamily: mono,
    fontSize: "14px",
    color: dim,
    display: "grid",
    gap: "8px",
  }),

  footer: make({
    ...column,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "16px",
    paddingBlock: "28px",
    fontFamily: mono,
    fontSize: "13px",
    color: dim,
  }),
  footerMark: make({ display: "block", height: "22px", width: "auto" }),
  links: make({ display: "flex", flexWrap: "wrap", gap: "20px" }),
  link: make(
    {
      textDecoration: "none",
      borderBottomWidth: "1px",
      borderBottomStyle: "solid",
      borderBottomColor: rule,
    },
    Style.when(When.hover, { color: ink, borderBottomColor: accent }),
  ),

  lost: make({ ...column, paddingBlock: "clamp(60px, 14vw, 160px)" }),
} as const;

const button = make(
  {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    padding: "12px 20px",
    border: "1px solid",
    borderColor: ink,
    borderRadius: "4px",
    fontFamily: mono,
    fontSize: "14px",
    fontWeight: "600",
    textDecoration: "none",
    color: ink,
    transition: "transform 120ms ease, background 120ms ease",
  },
  Style.when(When.hover, { background: "rgb(250 237 218 / 0.08)" }),
  Style.when(When.active, { transform: "translateY(1px)" }),
  Style.when(When.reducedMotion, { transition: "none" }),
);
const primary = Style.merge(
  button,
  make(
    { background: accent, borderColor: accent, color: palette.black },
    Style.when(When.hover, { background: "#ff6a1f" }),
  ),
);

type Name = keyof typeof styles | "button" | "primary";
/** Every page style as the class names that apply it, for an `.astro` file's `class`. */
export const classes = Object.fromEntries(
  Object.entries({ ...styles, button, primary }).map(([name, style]) => [name, cssClass(style)]),
) as Readonly<Record<Name, string>>;

// A section printed the other way up: cream ground, black ink.
const inverted = make({ background: ground, color: ink });
/** The class and inline bindings for a cream band. */
export const cream = {
  class: cssClass(inverted),
  style: [
    Var.bind(ground, palette.cream),
    Var.bind(ink, palette.black),
    Var.bind(dim, "#5a5148"),
    Var.bind(rule, "#d9cbb4"),
  ]
    .map((binding) => `${binding.name}:${binding.value}`)
    .join(";"),
} as const;
