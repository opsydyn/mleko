import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";
import {
  genreFamilies,
  genreFamily,
  Sleeve,
  SleeveStatus,
  type GenreFamily,
  type SleeveStatus as Status,
} from "@opsydyn/effect-knobs";

import { within } from "./decide";

// Records that do not exist, with artwork drawn for this page.
const night = {
  name: "night signal",
  title: "Night Signal",
  artist: "Kestrel",
  album: "Low Tide",
  year: "1997",
  genre: "Techno",
};
const slip = {
  name: "slipstream",
  title: "Slipstream",
  artist: "Vela Park",
  album: "Slipstream",
  year: "1974",
  genre: "Jazz+Funk",
};
const lantern = {
  name: "paper lantern",
  title: "Paper Lantern (Extended Midnight Version)",
  artist: "The Ninth Hour",
  album: "Paper Lantern",
  genre: "Synthpop",
};
const artwork = {
  night: "/sleeves/night-signal.svg",
  slip: "/sleeves/slipstream.svg",
  lantern: "/sleeves/paper-lantern.svg",
};
const of = (tags: typeof night | typeof lantern, picture: string) =>
  SleeveStatus.Tagged({ tags: { ...tags, picture } });
const bare = (tags: typeof night) => SleeveStatus.Tagged({ tags });

type Shown = readonly [name: string, status: Status];
const states: ReadonlyArray<Shown> = [
  ["Empty", SleeveStatus.Empty()],
  ["Reading", SleeveStatus.Reading({ name: night.name })],
  ["Artwork", of(night, artwork.night)],
  ["Artwork that will not load", of(night, "/sleeves/missing.png")],
  ["No artwork", bare(night)],
  ["A genre with no family", SleeveStatus.Tagged({ tags: { ...night, genre: "Soundtrack" } })],
  ["No genre", SleeveStatus.Tagged({ tags: { name: night.name } })],
  ["Failed", SleeveStatus.Failed({ reason: "Unable to read the file" })],
];
// A genre a tag might name for each family, to be read off its plate.
const named: Readonly<Record<GenreFamily, string>> = {
  Electronic: "Eurodance",
  Techno: "Detroit Techno",
  House: "Deep House",
  Trance: "Goa Trance",
  Acid: "Acid House",
  Electro: "Electro-Funk",
  Synthwave: "Retrowave",
  IDM: "Braindance",
  Rave: "Happy Hardcore",
  Bass: "UK Garage",
  DrumAndBass: "Drum & Bass",
  Dubstep: "Dubstep",
  Ambient: "Downtempo",
  HipHop: "Hip-Hop",
  Soul: "Funk",
  Rock: "Garage Rock",
  Metal: "Heavy Metal",
  Thrash: "Thrash Metal",
  DeathMetal: "Death Metal",
  BlackMetal: "Black Metal",
  Doom: "Stoner Doom",
  PowerMetal: "Power Metal",
  Industrial: "EBM",
  Gothic: "Darkwave",
  Pop: "Synthpop",
  Jazz: "Bebop",
  Classical: "Baroque",
  Folk: "Bluegrass",
  Reggae: "Dub",
  Latin: "Bossa Nova",
  Spoken: "Audiobook",
  Unknown: "Soundtrack",
};
const faces: ReadonlyArray<Shown> = genreFamilies.map((family) => [
  // The caption is the family the library makes of the name, as a caller would get it.
  genreFamily(named[family]),
  SleeveStatus.Tagged({ tags: { ...night, genre: named[family] } }),
]);
const worded: ReadonlyArray<Shown> = [
  ["Artwork", of(slip, artwork.slip)],
  ["No artwork", bare(night)],
  ["A long title", of(lantern, artwork.lantern)],
  ["No tags", SleeveStatus.Tagged({ tags: { name: "untitled 04" } })],
  ["Reading", SleeveStatus.Reading({ name: night.name })],
  ["Empty", SleeveStatus.Empty()],
  ["Failed", SleeveStatus.Failed({ reason: "Unable to read the file" })],
];
const widths = [32, 64, 128, 256] as const;
const heights = [24, 40, 64] as const;

const page = Style.make({ display: "grid", gap: "18px" });
const heading = Style.make({ margin: "22px 0 0", fontSize: "15px", fontWeight: "600" });
const wall = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, 128px)",
  gap: "24px",
});
const row = Style.make({ display: "flex", alignItems: "flex-end", gap: "24px", flexWrap: "wrap" });
const strips = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, 240px)",
  gap: "14px 28px",
});
const tile = Style.make({ display: "grid", gap: "8px", margin: "0", minWidth: "0" });
const caption = Style.make({ fontSize: "12px", lineHeight: "1.3", opacity: "0.7" });

const Message = UiSchema.TaggedEnum({ Refused: { picture: Schema.String } });
type View = Html.H<(typeof Message)["Type"]>;

const sleeve = (h: View, key: string, layout: "Cover" | "Strip" | "Card", [name, status]: Shown) =>
  Sleeve(h, {
    key,
    props: { label: name, layout, legend: "NO DISC", status },
    onEmit: ({ picture }) => Message.Refused({ picture }),
  });
const cover = (h: View, group: string, shown: Shown, width: number, text: string) =>
  h.figure
    .key(`${group} ${shown[0]} ${width}`)
    .pipe(css(tile))
    .style({ width: `${width}px` })
    .children(
      sleeve(h, `${group} ${shown[0]} ${width}`, "Cover", shown),
      h.figcaption.pipe(css(caption)).children(text),
    );
const strip = (h: View, shown: Shown, height: number) =>
  h.div
    .key(`${shown[0]} ${height}`)
    .style({ height: `${height}px` })
    .children(sleeve(h, `strip ${shown[0]} ${height}`, "Strip", shown));
const card = (h: View, shown: Shown, width: number) =>
  h.div
    .key(`${shown[0]} ${width}`)
    .style({ width: `${width}px` })
    .children(sleeve(h, `card ${shown[0]} ${width}`, "Card", shown));

const Sleeves = Html.component({
  name: "Sleeves",
  message: Message,
  // The pictures the sleeves have said they could not draw.
  model: Schema.Array(Schema.String),
}).make({
  init: () => [],
  update: { Refused: ($, { picture }) => $.set([...$.model, picture]) },
  view: (h, refused) =>
    h.div.pipe(css(page)).children(
      h.h2.pipe(css(heading)).children("States"),
      h.div
        .pipe(css(wall))
        .children(states.map((shown) => cover(h, "state", shown, 128, shown[0]))),
      h.output.pipe(css(caption)).children("Refused: " + refused.join(", ")),
      h.h2.pipe(css(heading)).children("Genre families"),
      h.div.pipe(css(wall)).children(faces.map((shown) => cover(h, "face", shown, 128, shown[0]))),
      h.h2.pipe(css(heading)).children("Sizes"),
      h.div
        .pipe(css(row))
        .children(
          widths.flatMap((width) =>
            [states[2]!, faces[4]!, faces[8]!].map((shown) =>
              cover(h, "size", shown, width, `${width}px`),
            ),
          ),
        ),
      h.h2.pipe(css(heading)).children("Strip, at 24, 40 and 64 pixels tall"),
      h.div
        .pipe(css(strips))
        .children(heights.flatMap((height) => worded.map((shown) => strip(h, shown, height)))),
      h.h2.pipe(css(heading)).children("Card, at 160 and 280 pixels wide"),
      h.div.pipe(css(row)).children(
        [worded[0]!, worded[1]!, worded[2]!, worded[5]!].map((shown) => card(h, shown, 160)),
        card(h, worded[0]!, 280),
      ),
    ),
});

export const mountSleeves = () =>
  within("[data-sleeves]", (element) => BrowserHost.mountEffect(Sleeves, {}, element));
