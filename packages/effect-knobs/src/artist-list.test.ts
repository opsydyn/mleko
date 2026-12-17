import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";

import { ArtistList, ArtistListEvent } from "./artist-list.ts";
import { LineFocus } from "./track-table.ts";

const artists = [
  { id: "cox", name: "Carl Cox", albums: 1, tracks: 2 },
  { id: "kanz", name: "Valentino Kanzyani", albums: 3, tracks: 14 },
  // An artist whose library does not say how many tracks are theirs.
  { id: "some", name: "Somebody", albums: 2 },
];
const props = { label: "Artists", artists, empty: "No artists" };
const grid = HtmlLocator.role("grid", { name: "Artists" });
const line = (id: string) => Locator.attr("data-id", id);
const lines = Locator.attr("data-id");

it.effect("lists a line to an artist, with their albums and tracks counted", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ArtistList, props);
    s.expectMount(LineFocus());
    s.expect(grid)
      .toExist()
      .expect(HtmlLocator.role("columnheader"))
      .toHaveCount(3)
      .expect(lines)
      .toHaveCount(3)
      .expect(Locator.inside(line("some"), Locator.text("2")))
      .toExist()
      .expect(Locator.inside(line("kanz"), Locator.text("14")))
      .toExist();
  }),
);

it.effect("reports a line pressed or moved to as picked, and one entered as opened", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ArtistList, props);
    s.expectMount(LineFocus());
    s.click(line("cox"))
      .emitted(ArtistListEvent.Selected({ id: "cox" }))
      .keydown(line("kanz"), "Enter")
      .emitted(ArtistListEvent.Chosen({ id: "kanz" }));
    const moved = yield* HtmlScene.make(ArtistList, props);
    moved
      .expectMount(LineFocus())
      .mounted(LineFocus, "kanz")
      .emitted(ArtistListEvent.Selected({ id: "kanz" }));
  }),
);

it.effect("marks the picked artist and stops Tab on it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ArtistList, { ...props, selected: "kanz" });
    s.expectMount(LineFocus());
    s.expect(line("kanz"))
      .toHaveAttribute("aria-selected", "true")
      .expect(line("kanz"))
      .toHaveAttribute("tabindex", "0")
      .expect(line("cox"))
      .toHaveAttribute("tabindex", "-1");
  }),
);

it.effect(
  "says what it was given to say while it lists nothing, and takes nothing out of use",
  () =>
    Effect.gen(function* () {
      const empty = yield* HtmlScene.make(ArtistList, { ...props, artists: [] });
      empty.expectMount(LineFocus());
      empty
        .expect(lines)
        .toHaveCount(0)
        .expect(Locator.inside(grid, Locator.text("No artists")))
        .toExist();
      const out = yield* HtmlScene.make(ArtistList, { ...props, disabled: true });
      out.expectMount(LineFocus());
      out.click(line("cox")).expectIgnored().keydown(line("cox"), "Enter").expectIgnored();
    }),
);

it.effect("leaves a count empty where the library does not say it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ArtistList, props);
    s.expectMount(LineFocus());
    s.expect(Locator.inside(line("some"), Locator.text("undefined"))).toHaveCount(0);
  }),
);
