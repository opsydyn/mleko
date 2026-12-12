import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Boolean as Bool, Effect, Option, Schema } from "effect";

import { faces, forced } from "./skin.ts";
import { StatusLine, Ticker } from "./status.ts";

const Line = Html.component({ name: "Line", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) => StatusLine(h, { text: "Decoding night-signal.mp3", id: "said" }),
});

const styleOf = (className: string | undefined) => {
  const style = Style.fromClassName(className ?? "").style;
  return (name: Parameters<typeof Style.get>[1]) => Option.getOrUndefined(Style.get(style, name));
};

it.effect("says its message as a status, so a change is announced without taking focus", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Line, {});
    s.expect(HtmlLocator.role("status")).toHaveText("Decoding night-signal.mp3");
    // A caller that writes the line itself finds it by the id it gave.
    expect(s.query(HtmlLocator.role("status"))?.attrs?.["id"]).toBe("said");
  }),
);

it.effect("keeps to one line in the display face, cutting a long message short", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Line, {});
    const line = styleOf(s.query(HtmlLocator.role("status"))?.attrs?.["class"]);
    expect(line("whiteSpace")).toBe("nowrap");
    expect(line("textOverflow")).toBe("ellipsis");
    expect(line("overflow")).toBe("hidden");
    expect(line("fontFamily")).toBe(faces.display);
    // Scaled by the surface it is on, and never under 9px.
    expect(line("fontSize")).toBe("max(9px, calc(11 * var(--status-unit, 1px)))");
  }),
);

const long = "Nueva York (Extended Club Mix, 2026 Remaster)";
const Title = Html.component({ name: "Title", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) => Ticker(h, { text: long }),
});

it.effect("shows a line whole in a pane that measures itself, so a long one can travel", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Title, {});
    const pane = s.query(Locator.attr("data-ticker"));
    // The whole line is there to be read, and in the tooltip for a reader it does not move for.
    s.expect(Locator.attr("data-ticker")).toHaveText(long);
    expect(pane?.attrs?.["title"]).toBe(long);
    const style = styleOf(pane?.attrs?.["class"]);
    expect(style("overflow")).toBe("hidden");
    expect(style("whiteSpace")).toBe("nowrap");
    // The distance it travels is measured against this pane.
    expect(style("containerType")).toBe("inline-size");
    expect(style("textOverflow")).toBe("ellipsis");
  }),
);

it.effect("fades a travelling line only where it moves, and never with colours forced", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Title, {});
    const pane = s.query(Locator.attr("data-ticker"));
    const moving = Style.fromClassName(
      (pane?.children ?? []).flatMap((child) =>
        Bool.match(typeof child === "object" && child !== null && "attrs" in child, {
          onTrue: () => [(child as { attrs?: { class?: string } }).attrs?.class ?? ""],
          onFalse: () => [],
        }),
      )[0] ?? "",
    ).style;
    const under = (name: Parameters<typeof Style.get>[1], when?: When.Condition) =>
      Option.getOrUndefined(Style.get(moving, name, when));
    // A reader who has asked for less motion gets a still line, cut short, with no fade.
    expect(under("animation")).toBeUndefined();
    expect(under("maskImage")).toBeUndefined();
    // Otherwise it travels behind a fade in, a solid stretch and a fade out.
    expect(under("animation", When.motionSafe)).toContain("11s");
    expect(under("maskImage", When.motionSafe)?.match(/linear-gradient/g)).toHaveLength(3);
    // Each fade is as wide as what the pane cannot show of the line, up to the longest:
    // none on a line that fits, and a few pixels on one a few pixels too long.
    expect(under("maskSize", When.motionSafe)).toContain(
      "calc(100cqi - clamp(0px, calc(100% - 100cqi), 1.5em) + 2 * 1.5px) 100%",
    );
    // With colours forced every letter keeps its contrast: it travels, unfaded.
    expect(under("maskImage", When.all(When.motionSafe, forced))).toBe("none");
  }),
);
