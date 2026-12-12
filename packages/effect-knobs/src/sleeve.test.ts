import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay, HtmlScene, TestImages } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Layer, Option, Schema } from "effect";

import { genreFamilies } from "./genre.ts";
import { artOf, Sleeve, SleeveStatus } from "./sleeve.ts";

const tags = {
  name: "night signal",
  title: "Night Signal",
  artist: "Kestrel",
  album: "Low Tide",
  genre: "Techno",
};
const props = {
  label: "Deck A track",
  layout: "Cover" as const,
  legend: "NO DISC",
  status: SleeveStatus.Empty(),
};
interface Given {
  readonly name: string;
  readonly title?: string;
  readonly artist?: string;
  readonly album?: string;
  readonly genre?: string;
  readonly year?: string;
  readonly picture?: string;
}
const tagged = (given: Given) => ({ ...props, status: SleeveStatus.Tagged({ tags: given }) });
const { album: _album, ...single } = tags;
const sleeve = Locator.attr("data-layout", "Cover");
const readout = Locator.inside(sleeve, Locator.attr("data-part", "readout"));
const plate = Locator.inside(sleeve, Locator.attr("data-part", "plate"));
const picture = Locator.inside(sleeve, Locator.tag("img"));
const ground = Locator.inside(sleeve, Locator.attr("data-part", "ground"));
const forced = When.media("(forced-colors: active)");

it.effect("says what it is waiting for, reading, or could not read", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sleeve, props);
    s.expect(sleeve)
      .toHaveAttributes({
        role: "img",
        "data-state": "Empty",
        "data-face": "Blank",
        "aria-label": "Deck A track: Empty",
      })
      .expect(readout)
      .toHaveText("NO DISC")
      .props({ ...props, status: SleeveStatus.Reading({ name: "night signal" }) })
      .expect(sleeve)
      .toHaveAttributes({
        "data-state": "Reading",
        "data-face": "Blank",
        "aria-label": "Deck A track: Reading night signal",
      })
      .props({ ...props, status: SleeveStatus.Reading({}) })
      .expect(sleeve)
      .toHaveAttribute("aria-label", "Deck A track: Reading")
      .props({ ...props, status: SleeveStatus.Failed({ reason: "Unable to read the file" }) })
      .expect(sleeve)
      .toHaveAttributes({
        "data-state": "Failed",
        "data-face": "Blank",
        "aria-label": "Deck A track: Failed: Unable to read the file",
        title: "Unable to read the file",
      })
      .expect(readout)
      .toHaveText("ERROR");
  }),
);

it.effect("draws a track without artwork as its genre, named on a plate", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sleeve, tagged(tags));
    s.expect(sleeve)
      .toHaveAttributes({
        "data-state": "Tagged",
        "data-face": "Genre",
        "data-family": "Techno",
        "data-art": false,
        title: "Night Signal",
        "aria-label":
          "Deck A track: Night Signal by Kestrel, from Low Tide. No artwork. Genre: Techno.",
      })
      .expect(plate)
      .toHaveText("Techno")
      // The label has said the genre: the plate is not read out a second time.
      .expect(plate)
      .toHaveAttribute("aria-hidden", "true")
      .expect(picture)
      .toBeAbsent();
  }),
);

it.effect("names a genre it has no family for, and draws no plate for none", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sleeve, tagged({ ...tags, genre: "Soundtrack" }));
    s.expect(sleeve)
      .toHaveAttributes({ "data-face": "Genre", "data-family": "Unknown" })
      .expect(plate)
      .toHaveText("Soundtrack")
      // A file with no tags at all is still a track: it goes by its file's name.
      .props({ ...props, status: SleeveStatus.Tagged({ tags: { name: "night signal" } }) })
      .expect(sleeve)
      .toHaveAttributes({
        "data-face": "Genre",
        "data-family": "Unknown",
        title: "night signal",
        "aria-label": "Deck A track: night signal. No artwork.",
      })
      .expect(plate)
      .toBeAbsent();
  }),
);

it.effect("draws the family its caller names over the one the genre suggests", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sleeve, { ...tagged(tags), family: "Ambient" as const });
    s.expect(sleeve).toHaveAttribute("data-family", "Ambient").expect(plate).toHaveText("Techno");
  }),
);

it.effect(
  "draws every family a ground of its own, in gradients, and none with the user's colours forced",
  () =>
    Effect.gen(function* () {
      const grounds = yield* Effect.forEach(genreFamilies, (family) =>
        Effect.gen(function* () {
          const s = yield* HtmlScene.make(Sleeve, { ...tagged(tags), family });
          s.expect(sleeve).toHaveAttribute("data-family", family);
          const drawn = Style.fromClassName(s.query(ground)?.attrs?.["class"] ?? "").style;
          const picture = Option.getOrUndefined(Style.get(drawn, "background"));
          // Nothing is fetched: a ground is gradients and flat colour, and no address.
          expect(String(picture)).toMatch(/gradient\(/);
          expect(String(picture)).not.toMatch(/url\(/);
          expect(Option.getOrUndefined(Style.get(drawn, "background", forced))).toBe("Canvas");
          return String(picture);
        }),
      );
      expect(new Set(grounds).size).toBe(genreFamilies.length);
    }),
);

it("goes by what was last heard of the picture it has now, and no other", () => {
  expect(artOf(null, undefined)).toBeUndefined();
  expect(artOf({ picture: "blob:night", drawn: true }, undefined)).toBeUndefined();
  expect(artOf(null, "blob:night")).toBe("Pending");
  expect(artOf({ picture: "blob:night", drawn: true }, "blob:night")).toBe("Drawn");
  expect(artOf({ picture: "blob:night", drawn: false }, "blob:night")).toBe("Broke");
  // The last track's picture says nothing of this one's.
  expect(artOf({ picture: "blob:night", drawn: true }, "blob:slip")).toBe("Pending");
  expect(artOf({ picture: "blob:night", drawn: false }, "blob:slip")).toBe("Pending");
});

// A strip and a card: the square with the track's words beside or beneath it.
const strip = Locator.attr("data-layout", "Strip");
const card = Locator.attr("data-layout", "Card");
const part = (root: Locator.Locator, name: string) =>
  Locator.inside(root, Locator.attr("data-part", name));

it.effect("a strip says its track in words of its own, beside a square that says the rest", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sleeve, { ...tagged(tags), layout: "Strip" as const });
    s.expect(strip)
      .toHaveAttributes({
        role: "group",
        "aria-label": "Deck A track",
        "data-state": "Tagged",
        "data-face": "Genre",
        "data-family": "Techno",
        title: "Night Signal",
      })
      .expect(part(strip, "headline"))
      .toHaveText("Night Signal")
      .expect(part(strip, "detail"))
      .toHaveText("Kestrel")
      // A strip has no room for the album: a card shows it.
      .expect(part(strip, "album"))
      .toBeAbsent()
      .expect(part(strip, "square"))
      .toHaveAttributes({ role: "img", "aria-label": "No artwork. Genre: Techno." })
      .expect(part(strip, "plate"))
      .toHaveText("Techno")
      // The words beside the square say what its readout would.
      .expect(part(strip, "readout"))
      .toBeAbsent()
      // A file with no tags goes by its name, and has no second line.
      .props({
        ...props,
        layout: "Strip" as const,
        status: SleeveStatus.Tagged({ tags: { name: "night signal" } }),
      })
      .expect(part(strip, "headline"))
      .toHaveText("night signal")
      .expect(part(strip, "detail"))
      .toBeAbsent()
      .expect(part(strip, "square"))
      .toHaveAttribute("aria-label", "No artwork.");
  }),
);

it.effect("a strip with no track says so in words, and its square says nothing", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sleeve, { ...props, layout: "Strip" as const });
    s.expect(strip)
      .toHaveAttributes({ "data-state": "Empty", "data-face": "Blank" })
      .expect(part(strip, "headline"))
      .toHaveText("NO DISC")
      .expect(part(strip, "square"))
      .toHaveAttributes({ "aria-hidden": "true", role: false })
      .props({
        ...props,
        layout: "Strip" as const,
        status: SleeveStatus.Reading({ name: "night signal" }),
      })
      .expect(part(strip, "headline"))
      .toHaveText("Reading")
      .expect(part(strip, "detail"))
      .toHaveText("night signal")
      .props({
        ...props,
        layout: "Strip" as const,
        status: SleeveStatus.Failed({ reason: "Unable to read the file" }),
      })
      .expect(strip)
      .toHaveAttributes({ "data-state": "Failed", title: "Unable to read the file" })
      .expect(part(strip, "headline"))
      .toHaveText("Error")
      .expect(part(strip, "detail"))
      .toHaveText("Unable to read the file");
  }),
);

it.effect("a card shows the album too, with its year", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sleeve, {
      ...tagged({ ...tags, year: "1997" }),
      layout: "Card" as const,
    });
    s.expect(card)
      .toHaveAttributes({ role: "group", "aria-label": "Deck A track" })
      .expect(part(card, "headline"))
      .toHaveText("Night Signal")
      .expect(part(card, "detail"))
      .toHaveText("Kestrel")
      .expect(part(card, "album"))
      .toHaveText("Low Tide · 1997")
      .props({ ...tagged({ ...single, year: "1997" }), layout: "Card" as const })
      .expect(part(card, "album"))
      .toHaveText("1997")
      .props({ ...tagged(tags), layout: "Card" as const })
      .expect(part(card, "album"))
      .toHaveText("Low Tide");
  }),
);

// A shelf that holds one sleeve, swaps the track in it, and notes what it refused.
const night = "blob:night";
const slip = "blob:slip";
const Message = UiSchema.TaggedEnum({
  Swapped: {},
  Refused: { picture: Schema.String },
});
const Shelf = Html.component({
  name: "Shelf",
  message: Message,
  model: Schema.Struct({ picture: Schema.String, refused: Schema.Array(Schema.String) }),
}).make({
  init: () => ({ picture: night, refused: [] }),
  update: {
    Swapped: ($) => $.evolve({ picture: slip }),
    Refused: ($, { picture }) => $.evolve({ refused: [...$.model.refused, picture] }),
  },
  view: (h, model) =>
    h.div.children(
      Sleeve(h, {
        props: tagged({ ...tags, picture: model.picture }),
        onEmit: ({ picture: refused }) => Message.Refused({ picture: refused }),
      }),
      h.button.on("click", Message.Swapped()).children("Next"),
      h.output.children(model.refused.join(", ")),
    ),
});
const refused = HtmlLocator.role("status");
const next = HtmlLocator.role("button", { name: "Next" });

it.layer(Layer.mergeAll(TestHost.layer(), TestImages.layer), { buildPerTest: true })(
  "a sleeve whose track has a picture",
  (it) => {
    it.effect("shows the genre until the picture has loaded, then the picture", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Shelf, {});
        yield* play.expect(sleeve).toHaveAttributes({
          "data-face": "Genre",
          "data-art": "Pending",
          // Not yet known to have artwork or to lack it.
          "aria-label": "Deck A track: Night Signal by Kestrel, from Low Tide. Genre: Techno.",
        });
        yield* play.expect(picture).toBeAbsent();
        yield* TestImages.load({ src: night });
        yield* TestHost.settle;
        yield* play.expect(sleeve).toHaveAttributes({
          "data-face": "Art",
          "data-art": "Drawn",
          "aria-label": "Deck A track: Night Signal by Kestrel, from Low Tide. Artwork.",
        });
        // The sleeve has spoken for the picture.
        yield* play.expect(picture).toHaveAttributes({ src: night, alt: "" });
        yield* play.expect(refused).toHaveText("");
      }),
    );

    it.effect("falls back to the genre when the picture cannot be drawn, and says so once", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Shelf, {});
        yield* TestImages.fail({ src: night });
        yield* TestHost.settle;
        yield* play.expect(sleeve).toHaveAttributes({
          "data-face": "Genre",
          "data-art": "Broke",
          "aria-label":
            "Deck A track: Night Signal by Kestrel, from Low Tide. No artwork. Genre: Techno.",
        });
        yield* play.expect(picture).toBeAbsent();
        yield* play.expect(plate).toHaveText("Techno");
        yield* play.expect(refused).toHaveText(night);
      }),
    );

    it.effect("starts again with each track: one picture's fate is not the next one's", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Shelf, {});
        yield* TestImages.load({ src: night });
        yield* TestHost.settle;
        yield* play.expect(sleeve).toHaveAttribute("data-art", "Drawn");
        yield* play.click(next);
        yield* play
          .expect(sleeve)
          .toHaveAttributes({ "data-face": "Genre", "data-art": "Pending" });
        yield* play.expect(picture).toBeAbsent();
        yield* TestImages.fail({ src: slip });
        yield* TestHost.settle;
        yield* play.expect(sleeve).toHaveAttribute("data-art", "Broke");
        yield* play.expect(refused).toHaveText(slip);
      }),
    );
  },
);
