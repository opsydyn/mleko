import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option, Schema, Match } from "effect";

import { cells, glyph, Lcd } from "./lcd.ts";

const kinds = (value: string, digits?: number) =>
  cells(value, digits).map((cell) =>
    Match.value(cell).pipe(
      Match.when({ kind: "Digit" }, ({ lit }) => lit || "blank"),
      Match.orElse(({ kind }) => kind),
    ),
  );

it("lights the right segments for each digit", () => {
  // Segments are lettered a to g: top, upper right, lower right, bottom, lower left,
  // upper left, middle.
  expect(glyph("8")).toBe("abcdefg");
  expect(glyph("0")).toBe("abcdef");
  expect(glyph("1")).toBe("bc");
  expect(glyph("7")).toBe("abc");
  expect(glyph("4")).toBe("bcfg");
  expect(glyph("-")).toBe("g");
  expect(glyph(" ")).toBe("");
});

it("draws the letters a segment display can, in either case, and blanks the rest", () => {
  expect(glyph("b")).toBe(glyph("B"));
  expect(glyph("E")).toBe("adefg");
  expect(glyph("?")).toBe("");
});

it("gives points and colons their own narrow cells between the digits", () => {
  expect(kinds("128.0")).toEqual(["bc", "abdeg", "abcdefg", "Dot", "abcdef"]);
  expect(kinds("1:23.4")).toEqual(["bc", "Colon", "abdeg", "abcdg", "Dot", "bcfg"]);
});

it("pads to a fixed number of digits so a changing value does not shift about", () => {
  expect(kinds("7.5", 4)).toEqual(["blank", "blank", "abc", "Dot", "acdfg"]);
  // A value too long for the width is shown whole, not cut.
  expect(kinds("12345", 3)).toHaveLength(5);
});

const Pane = Html.component({ name: "Pane", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) =>
    Lcd(h, {
      label: "Deck A",
      readouts: [
        { caption: "BPM", value: "128.0", digits: 5 },
        { caption: "Pitch", value: "-2.4", unit: "%" },
      ],
    }),
});

it.effect("names the pane and each readout in words, with the segments kept out of the way", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Pane, {});
    s.expect(HtmlLocator.role("group", { name: "Deck A" })).toExist();
    s.expect(HtmlLocator.role("img", { name: "BPM 128.0" })).toExist();
    s.expect(HtmlLocator.role("img", { name: "Pitch -2.4 %" })).toExist();
    // 1, 2, 8 and 0 light 20 segments; a minus, 2 and 4 light 10 more.
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(30);
  }),
);

it("keeps a signed reading the same width whichever sign it has", () => {
  // A plus has no segments, so it is a blank cell: the same room as a minus.
  const widths = ["+1.3", "-1.3", "0.0", "8.0"].map((value) => kinds(value, 3).length);
  expect(new Set(widths).size).toBe(1);
});

it.effect("never wraps its readouts, so a wider value cannot make the pane taller", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Pane, {});
    const pane = s.query(HtmlLocator.role("group", { name: "Deck A" }));
    const style = Style.fromClassName(pane?.attrs?.["class"] ?? "").style;
    expect(Option.getOrUndefined(Style.get(style, "flexWrap"))).toBe("nowrap");
  }),
);

const Annunciated = Html.component({
  name: "Annunciated",
  message: Schema.Never,
  model: Schema.Null,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    Lcd(h, {
      label: "Deck A",
      readouts: [{ caption: "Time", value: "1" }],
      annunciators: {
        label: "96 kHz, 24-bit, resampled to 48 kHz",
        items: [
          { text: "96k", lit: true },
          { text: "24bit", lit: true },
          { text: "Direct", lit: false },
        ],
      },
    }),
});

it.effect("names its annunciators in words, and lights only the lit ones", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Annunciated, {});
    s.expect(HtmlLocator.role("img", { name: "96 kHz, 24-bit, resampled to 48 kHz" })).toExist();
    s.expect(HtmlLocator.role("img", { name: "Time 1" })).toExist();
    // A 1 lights two segments; two annunciators are lit, and the third is only printed.
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(4);
    expect(s.all(Locator.text("Direct"))).toHaveLength(1);
  }),
);

it.effect("stacks its annunciators under its readouts, which keep their one row", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Annunciated, {});
    const pane = s.query(HtmlLocator.role("group", { name: "Deck A" }));
    const style = Style.fromClassName(String(pane?.attrs?.["class"] ?? "")).style;
    expect(Option.getOrUndefined(Style.get(style, "flexDirection"))).toBe("column");
  }),
);
