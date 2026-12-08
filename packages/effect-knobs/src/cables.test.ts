import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";

import { Cables, Hang } from "./cables.ts";

const osc = { from: "osc", to: "filter", colour: "#c8442e" };

it.effect("is a picture only: the patch list is what a screen reader reads", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Cables, { cables: [] });
    s.expectMount(Hang({ cables: [], layout: 0 }))
      .expect(HtmlLocator.role("img"))
      .toHaveCount(0)
      .expect(Locator.tag("svg"))
      .toHaveAttributes({ "aria-hidden": "true", "data-part": "cables" });
  }),
);

it.effect("hands the patch, and a moved layout, to the drawing", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Cables, { cables: [osc] });
    s.expectMount(Hang({ cables: [osc], layout: 0 }))
      .props({ cables: [osc], layout: 3 })
      .expectMount(Hang({ cables: [osc], layout: 3 }));
  }),
);
