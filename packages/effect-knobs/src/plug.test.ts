import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { Plug, plugPaint } from "./plug.ts";
import { Port } from "./port.ts";
import { forced } from "./skin.ts";

// The seated plug, drawn in CSS, from the paint `Cables` also draws the plug in hand from:
// see `plug.dom.test.ts` for that side.

const colour = "#c8442e";

const Alone = Html.component({ name: "Alone", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) => h.div.children(Plug(h, { colour })),
});
// Both plugs: the bit on its own, and the one seated in a port.
const plugs = Effect.gen(function* () {
  const alone = yield* HtmlScene.make(Alone, {});
  const seated = yield* HtmlScene.make(Port, {
    id: "osc",
    label: "Out",
    direction: "Out",
    joined: ["In"],
    plugs: [colour],
  });
  return [...alone.all(Locator.attr("data-plug")), ...seated.all(Locator.attr("data-plug"))];
});
type Node = { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined };
const styleOf = (node: Node | undefined) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const get = (style: Style.Style, property: Parameters<typeof Style.get>[1], when = When.always) =>
  Option.getOrUndefined(Style.get(style, property, when));

it.effect("seats the same plug bit in a port, in the cable's colour", () =>
  Effect.gen(function* () {
    const both = yield* plugs;
    expect(both).toHaveLength(2);
    for (const plug of both) {
      expect(plug.attrs?.["style"]).toContain(`--plug-colour:${colour}`);
      expect(plug.attrs?.["aria-hidden"]).toBe("true");
    }
    // Seated, it is the same face, sized to the port.
    const face = get(styleOf(both[0]), "backgroundImage");
    expect(get(styleOf(both[1]), "backgroundImage")).toBe(face);
  }),
);

it.effect("draws its bore, collar and ribs where the paint says, in CSS", () =>
  Effect.gen(function* () {
    const [plug] = yield* plugs;
    const face = get(styleOf(plug), "backgroundImage") ?? "";
    const p = plugPaint;
    expect(face).toContain(`${p.boreColour} 0 ${p.bore}%`);
    expect(face).toContain(`${p.collarShade}%, #000) ${p.bore + 1}% ${p.collar}%`);
    expect(face).toContain(`0 ${p.rib}deg, transparent ${p.rib}deg ${p.rib + p.ribGap}deg`);
    expect(face).toContain(`circle at ${p.lightX}% ${p.lightY}%`);
    const lit = get(styleOf(plug), "backgroundImage", forced);
    expect(lit).toContain(`CanvasText 0 ${p.forcedBore}%`);
  }),
);
