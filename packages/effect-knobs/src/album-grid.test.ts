import { HtmlLocator, HtmlPlay, HtmlScene, TestImages } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { AlbumGrid, AlbumGridEvent, albumFacts, TileFocus } from "./album-grid.ts";

const albums = [
  {
    id: "spoon",
    name: "Intec 50 EP",
    artist: "Carl Cox",
    year: 2006,
    genre: "Techno",
    tracks: 2,
    seconds: 835,
    picture: "blob:intec",
  },
  { id: "remix", name: "House Soul Remixes", genre: "House", tracks: 2, seconds: 1043 },
  { id: "cafe", name: "Café Sessions", artist: "Big Endians", year: 1999, tracks: 1 },
];
const props = { label: "Albums", albums, empty: "No albums" };
const crate = HtmlLocator.role("listbox", { name: "Albums" });
const tile = (id: string) => Locator.attr("data-id", id);
const tiles = Locator.attr("data-id");

it.effect("shows a sleeve to an album, with its name and who it is by under it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AlbumGrid, props);
    s.expectMount(TileFocus());
    s.expect(crate)
      .toExist()
      .expect(tiles)
      .toHaveCount(3)
      .expect(Locator.inside(tile("spoon"), Locator.text("Carl Cox")))
      .toExist()
      // An album by nobody in particular is by various artists.
      .expect(Locator.inside(tile("remix"), Locator.text("Various artists")))
      .toExist()
      .expect(tile("spoon"))
      .toHaveAttribute("aria-label", "Intec 50 EP, Carl Cox")
      .expect(tile("spoon"))
      .toHaveAttribute("aria-description", "2006 · 2 tracks · 13:55");
  }),
);

it.effect("reports an album pressed as picked, and one entered as opened", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AlbumGrid, props);
    s.expectMount(TileFocus());
    s.click(tile("remix"))
      .emitted(AlbumGridEvent.Selected({ id: "remix" }))
      .keydown(tile("cafe"), "Enter")
      .emitted(AlbumGridEvent.Chosen({ id: "cafe" }));
  }),
);

it.effect("reports the sleeve the arrow keys moved focus to as picked", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AlbumGrid, props);
    s.expectMount(TileFocus())
      .mounted(TileFocus, "cafe")
      .emitted(AlbumGridEvent.Selected({ id: "cafe" }));
  }),
);

it.effect("marks the picked album, and stops Tab on it, or on the first where none is", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AlbumGrid, { ...props, selected: "cafe" });
    s.expectMount(TileFocus());
    s.expect(tile("cafe"))
      .toHaveAttribute("aria-selected", "true")
      .expect(tile("cafe"))
      .toHaveAttribute("tabindex", "0")
      .expect(tile("spoon"))
      .toHaveAttribute("tabindex", "-1");
    const none = yield* HtmlScene.make(AlbumGrid, { ...props, selected: "gone" });
    none.expectMount(TileFocus());
    none.expect(tile("spoon")).toHaveAttribute("tabindex", "0");
  }),
);

it.effect(
  "says what it was given to say while it shows nothing, and takes nothing out of use",
  () =>
    Effect.gen(function* () {
      const empty = yield* HtmlScene.make(AlbumGrid, { ...props, albums: [] });
      empty.expect(tiles).toHaveCount(0).expect(Locator.text("No albums")).toExist();
      const out = yield* HtmlScene.make(AlbumGrid, { ...props, disabled: true });
      out.expectMount(TileFocus());
      out.click(tile("spoon")).expectIgnored().keydown(tile("spoon"), "Enter").expectIgnored();
    }),
);

it("says an album's year, its tracks and how long they run, where it knows them", () => {
  expect(albumFacts({ year: 2001, tracks: 12, seconds: 3725 })).toBe("2001 · 12 tracks · 1:02:05");
  expect(albumFacts({ tracks: 1 })).toBe("1 track");
});

const sleeves = Locator.attr("data-layout", "Cover");
const sleeveOn = (id: string) => Locator.inside(tile(id), sleeves);

it.layer(Layer.mergeAll(TestHost.layer(), TestImages.layer), { buildPerTest: true })(
  "an album grid's sleeves",
  (it) => {
    it.effect("draws an album its genre's face, and its cover once that has loaded", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(AlbumGrid, props);
        yield* play.expect(sleeves).toHaveCount(3);
        yield* play
          .expect(sleeveOn("remix"))
          .toHaveAttributes({ "data-face": "Genre", "data-family": "House" });
        yield* play
          .expect(sleeveOn("cafe"))
          .toHaveAttributes({ "data-face": "Genre", "data-family": "Unknown" });
        yield* TestImages.load({ src: "blob:intec" });
        yield* TestHost.settle;
        yield* play.expect(sleeveOn("spoon")).toHaveAttribute("data-face", "Art");
        // The sleeve is kept from assistive technology, which the album's label tells already.
        yield* play
          .expect(Locator.inside(tile("spoon"), Locator.attr("data-part", "art")))
          .toHaveAttribute("aria-hidden", "true");
      }),
    );
  },
);
