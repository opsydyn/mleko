import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { faces } from "./skin.ts";
import { StatusLine } from "./status.ts";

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
