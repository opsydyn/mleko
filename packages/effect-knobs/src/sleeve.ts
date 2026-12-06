import { Subscription, UiSchema } from "effect/ui";
import { Html, HtmlImages } from "effect/ui/html";
import { Global, Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Array as Arr, Match, Option, Schema, Stream } from "effect";

import { given } from "./decide.ts";
import { genreFamilies, genreFamily, genrePlates, type GenreFamily } from "./genre.ts";

// What a track comes in: its artwork, or, for a track that has none, a face drawn for
// its genre with the genre's name on it. It only displays. Reading a file's tags is the
// caller's, and so is the life of the picture's address; the sleeve is told what was
// found and draws it.

/** A track's tags, as the caller read them. */
const Tags = Schema.Struct({
  /** What to call the track when it has no title: its file's name without the extension. */
  name: Schema.String,
  title: Schema.optionalKey(Schema.String),
  artist: Schema.optionalKey(Schema.String),
  album: Schema.optionalKey(Schema.String),
  /** The genre as the tag names it, e.g. "Deep House". */
  genre: Schema.optionalKey(Schema.String),
  /** The year it came out, e.g. "1997". */
  year: Schema.optionalKey(Schema.String),
  /** The artwork's address: anything an `<img>` can load, an object URL included. */
  picture: Schema.optionalKey(Schema.String),
});
type Tags = typeof Tags.Type;

/** What the sleeve is of, as the caller knows it. */
export const SleeveStatus = UiSchema.TaggedEnum({
  Empty: {},
  // The track's tags are being read. `name` is what is going in, if the caller knows it.
  Reading: { name: Schema.optionalKey(Schema.String) },
  // A track, with whatever tags it had. One with none at all still has its name.
  Tagged: { tags: Tags },
  // The file could not be read, and why.
  Failed: { reason: Schema.String },
});
export type SleeveStatus = (typeof SleeveStatus)["Type"];

export const SleeveEvent = UiSchema.TaggedEnum({
  // The picture at this address could not be drawn, and the sleeve shows the genre
  // in its place. Told once for each address.
  Refused: { picture: Schema.String },
});
type SleeveEvent = (typeof SleeveEvent)["Type"];

const Message = UiSchema.TaggedEnum({
  // The picture at this address loaded, or could not be.
  Settled: { picture: Schema.String, drawn: Schema.Boolean },
});
type Message = (typeof Message)["Type"];

// The last picture heard of, and what became of it.
const Model = Schema.NullOr(Schema.Struct({ picture: Schema.String, drawn: Schema.Boolean }));
type Model = typeof Model.Type;

const layouts = ["Cover", "Strip", "Card"] as const;
type Layout = (typeof layouts)[number];

const Props = Schema.Struct({
  /** What the sleeve is of, for assistive technology, e.g. "Deck A track". */
  label: Schema.String,
  /**
   * `Cover` is the square alone. `Strip` is a row: the square, with the title and the
   * artist beside it. `Card` is the square with the title, artist and album beneath.
   * A cover and a card take their width from the caller's box, and a strip its height.
   */
  layout: Schema.Literals(layouts),
  status: SleeveStatus,
  /** What an empty sleeve says, e.g. "NO DISC". */
  legend: Schema.optionalKey(Schema.String),
  /** The family to draw, when the caller knows better than the genre's name does. */
  family: Schema.optionalKey(Schema.Literals(genreFamilies)),
});
type Props = typeof Props.Type;

const tagsOf = (status: SleeveStatus) =>
  SleeveStatus.match(status, {
    Empty: () => undefined,
    Reading: () => undefined,
    Tagged: ({ tags }) => tags,
    Failed: () => undefined,
  });
const pictureOf = (status: SleeveStatus) => tagsOf(status)?.picture;

type Art = "Pending" | "Drawn" | "Broke";
/**
 * What has become of `picture`, going by the last one heard of. Word of any other
 * picture says nothing of this one, which is still to load; no picture has no fate.
 */
export const artOf = (heard: Model, picture: string | undefined): Art | undefined =>
  given(picture, (now) =>
    Option.fromNullOr(heard).pipe(
      Option.filter((last) => last.picture === now),
      Option.match({
        onNone: (): Art => "Pending",
        onSome: ({ drawn }) => fate[`${drawn}`],
      }),
    ),
  );
const fate: Readonly<Record<string, Art>> = { true: "Drawn", false: "Broke" };

// Loaded out of sight first, so the sleeve knows whether the picture can be drawn
// before it shows one, and hears of it however quickly it loads.
const loading = (picture: string) =>
  Subscription.make("picture", picture, (src) =>
    Stream.fromEffect(HtmlImages.Images.use((images) => images.load({ src }))).pipe(
      Stream.map((status) => Message.Settled({ picture: src, drawn: status === "loaded" })),
    ),
  );

/** What a settled picture reports: a refusal, if it is the sleeve's own and it broke. */
const refusals = (
  picture: string,
  drawn: boolean,
  now: string | undefined,
): ReadonlyArray<SleeveEvent> =>
  Match.value({ ours: picture === now, drawn }).pipe(
    Match.when({ ours: true, drawn: false }, () => [SleeveEvent.Refused({ picture })]),
    Match.orElse(() => []),
  );

type Face = "Art" | "Genre" | "Blank";
const faceOf = (status: SleeveStatus, art: Art | undefined): Face =>
  Match.value({ tagged: status._tag === "Tagged", art }).pipe(
    Match.when({ tagged: true, art: "Drawn" }, (): Face => "Art"),
    Match.when({ tagged: true }, (): Face => "Genre"),
    Match.orElse((): Face => "Blank"),
  );

// A track as it is said: its title or its name, who it is by and what it is from.
const called = (tags: Tags) =>
  (tags.title ?? tags.name) +
  (given(tags.artist, (artist) => " by " + artist) ?? "") +
  (given(tags.album, (album) => ", from " + album) ?? "") +
  ".";
// Whether it has artwork is not said until that is known.
const artSaid = (art: Art | undefined) =>
  Match.value(art).pipe(
    Match.when("Drawn", () => " Artwork."),
    Match.when("Pending", () => ""),
    Match.orElse(() => " No artwork."),
  );
// The genre is said when it is what is drawn.
const genreSaid = (tags: Tags, art: Art | undefined) =>
  Match.value(art).pipe(
    Match.when("Drawn", () => ""),
    Match.orElse(() => given(tags.genre, (genre) => " Genre: " + genre + ".") ?? ""),
  );

/** What assistive technology hears beside the sleeve's name. */
const spoken = (status: SleeveStatus, art: Art | undefined) =>
  SleeveStatus.match(status, {
    Empty: () => "Empty",
    Reading: ({ name }) => "Reading" + (given(name, (named) => " " + named) ?? ""),
    Tagged: ({ tags }) => called(tags) + artSaid(art) + genreSaid(tags, art),
    Failed: ({ reason }) => "Failed: " + reason,
  });

// The whole of what the sleeve may have had to cut short, or cannot show at its size.
const hint = (status: SleeveStatus) =>
  SleeveStatus.match(status, {
    Empty: () => undefined,
    Reading: ({ name }) => name,
    Tagged: ({ tags }) => tags.title ?? tags.name,
    Failed: ({ reason }) => reason,
  });

// What the square says for itself where the track's words stand beside it.
const squareSaid = (tags: Tags, art: Art | undefined) =>
  Match.value(art).pipe(
    Match.when("Drawn", () => "Artwork for " + (tags.album ?? tags.title ?? tags.name) + "."),
    Match.when("Pending", () => "Artwork loading." + genreSaid(tags, art)),
    Match.orElse(() => "No artwork." + genreSaid(tags, art)),
  );

interface Words {
  readonly headline: string;
  readonly detail?: string | undefined;
  readonly album?: string | undefined;
}
// What a track is from and when, as far as its tags say.
const pressing = (tags: Tags) =>
  Option.getOrUndefined(
    Option.map(
      Arr.match(Arr.getSomes([tags.album, tags.year].map(Option.fromUndefinedOr)), {
        onEmpty: () => Option.none<string>(),
        onNonEmpty: (known) => Option.some(known.join(" · ")),
      }),
      (line) => line,
    ),
  );
/** The words a strip or a card stands beside its square. */
const words = (status: SleeveStatus, legend: string | undefined): Words =>
  SleeveStatus.match(status, {
    Empty: () => ({ headline: legend ?? "Empty" }),
    Reading: ({ name }) => ({ headline: "Reading", detail: name }),
    Tagged: ({ tags }) => ({
      headline: tags.title ?? tags.name,
      detail: tags.artist,
      album: pressing(tags),
    }),
    Failed: ({ reason }) => ({ headline: "Error", detail: reason }),
  });

/** What the readout says on a sleeve with no track to draw. */
const readout = (status: SleeveStatus, legend: string | undefined) =>
  SleeveStatus.match(status, {
    Empty: () => legend ?? "",
    Reading: () => "",
    Tagged: () => "",
    Failed: () => "ERROR",
  });

const plateColour = Var.string("sleeve-plate", { fallback: genrePlates.Unknown.plate });
const inkColour = Var.string("sleeve-ink", { fallback: genrePlates.Unknown.ink });
// Light crossing a disc as it is read.
const sheen = Global.keyframes("effect-knobs-sleeve-sheen", {
  from: { backgroundPosition: "150% 0" },
  to: { backgroundPosition: "-50% 0" },
});
// The picture comes up over the genre it was waited for behind.
const arrive = Global.keyframes("effect-knobs-sleeve-arrive", {
  from: { opacity: "0" },
  to: { opacity: "1" },
});
const state = (name: SleeveStatus["_tag"]) => When.data("state", name);
// Windows High Contrast and its like: the user's colours, and no pattern.
const forced = When.media("(forced-colors: active)");
const fill = { position: "absolute", inset: "0", display: "block" } as const;
// A square too small to read a word in: the ground alone says what it can.
const small = When.container("(max-width: 47px)");
// A strip too low for two lines: the title and the artist share one.
const low = When.container("(max-height: 39px)");
const cut = { minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

// Everything inside is sized from the square, in container units, so a sleeve keeps
// its proportions at any size the caller's box gives it.
const frame = Style.make({
  position: "relative",
  display: "block",
  boxSizing: "border-box",
  aspectRatio: "1",
  overflow: "hidden",
  containerType: "size",
  borderRadius: "2px",
  background: "#17181b",
  boxShadow: "inset 0 0.5px 0 rgb(255 255 255 / 0.22), 0 1px 2px rgb(0 0 0 / 0.6)",
  userSelect: "none",
});
// The square takes its size from the side its layout is given.
const squares: Readonly<Record<Layout, Style.Style>> = {
  Cover: Style.make({ width: "100%" }),
  Strip: Style.make({ flex: "none", height: "100%" }),
  Card: Style.make({ width: "100%" }),
};

const layers = (...background: ReadonlyArray<string>) =>
  Style.make({ ...fill, background: background.join(", ") });
const dots = (colour: string, radius: number, pitch: number, at: number) =>
  `radial-gradient(circle, ${colour} 0 ${radius}cqi, transparent ${radius + 0.2}cqi) ${at}cqi ${at}cqi / ${pitch}cqi ${pitch}cqi`;
const lines = (angle: number, colour: string, width: string, pitch: string) =>
  `repeating-linear-gradient(${angle}deg, ${colour} 0 ${width}, transparent ${width} ${pitch})`;
const disc = (at: string, colour: string, radius: number) =>
  `radial-gradient(circle at ${at}, ${colour} 0 ${radius}cqi, transparent ${radius + 0.3}cqi)`;

// Each family's ground: gradients alone, with no image to fetch. The plate covers the
// foot of the square, so what a ground is about sits in the upper four fifths.
const grounds: Readonly<Record<GenreFamily, Style.Style>> = {
  // The library's graphite, as a disc's surface: faint rings, and the rainbow a
  // pressed disc throws.
  Unknown: layers(
    "conic-gradient(from 200deg at 50% 50%, transparent, rgb(233 221 255 / 0.1) 7%, rgb(191 243 255 / 0.1) 13%, rgb(255 244 196 / 0.1) 19%, transparent 27%, transparent 50%, rgb(255 208 230 / 0.1) 57%, rgb(200 247 216 / 0.1) 63%, transparent 71%)",
    "repeating-radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.04) 0 0.6cqi, transparent 0.6cqi 3cqi)",
    "linear-gradient(180deg, #2b2d31, #17181b)",
  ),
  // A lit grid in the dark, and a glow coming up from the floor.
  Electronic: layers(
    "radial-gradient(90cqi 60cqi at 50% 82%, rgb(255 62 165 / 0.6), transparent 70%)",
    lines(0, "rgb(57 230 255 / 0.35)", "1px", "12.5cqi"),
    lines(90, "rgb(57 230 255 / 0.35)", "1px", "12.5cqi"),
    "#0b0d1a",
  ),
  // A speaker cone seen from its corner, moving.
  Bass: layers(
    "repeating-radial-gradient(circle at 0% 78%, #120818 0 6.4cqi, #c6ff3d 6.4cqi 7cqi, #3d1466 7cqi 13.4cqi, #c6ff3d 13.4cqi 14cqi)",
  ),
  // Pools of colour with no edge anywhere.
  Ambient: layers(
    "radial-gradient(60cqi 60cqi at 25% 28%, rgb(44 122 123 / 0.95), transparent 70%)",
    "radial-gradient(60cqi 60cqi at 78% 34%, rgb(59 63 143 / 0.95), transparent 70%)",
    "radial-gradient(64cqi 56cqi at 52% 76%, rgb(180 106 140 / 0.8), transparent 70%)",
    "#101827",
  ),
  // A poster in three blocks, printed in halftone.
  HipHop: layers(
    dots("rgb(17 17 17 / 0.5)", 1.1, 4, 0),
    "linear-gradient(135deg, #f2b61b 0 38%, #111111 38% 62%, #c8321e 62%)",
  ),
  // A sunburst, with the sun going down behind the plate.
  Soul: layers(
    disc("50% 78%", "#4a2412", 18),
    "repeating-conic-gradient(from 0deg at 50% 78%, #d9641e 0 15deg, #e8a917 15deg 30deg)",
  ),
  // Two colours torn across, behind an amplifier's cloth.
  Rock: layers(
    lines(90, "rgb(255 255 255 / 0.07)", "1px", "3px"),
    "linear-gradient(115deg, #17171a 0 55%, #b3201b 55%)",
  ),
  // Dark steel, cut in chevrons.
  Metal: layers(
    lines(60, "rgb(0 0 0 / 0.5)", "2cqi", "9cqi"),
    lines(-60, "rgb(0 0 0 / 0.5)", "2cqi", "9cqi"),
    "conic-gradient(from 20deg at 50% 40%, #2a2c30, #70757c 12%, #1c1d20 25%, #8d9299 38%, #2a2c30 50%, #70757c 62%, #1c1d20 75%, #8d9299 88%, #2a2c30)",
  ),
  // Sweets: polka dots, and a ribbon across one corner.
  Pop: layers(
    "linear-gradient(45deg, transparent 0 80%, #ffd23f 80% 93%, transparent 93%)",
    dots("rgb(255 255 255 / 0.85)", 2, 16, 0),
    dots("rgb(255 255 255 / 0.85)", 2, 16, 8),
    "#ff5fa2",
  ),
  // Flat shapes cut from paper, as on a record of the fifties.
  Jazz: layers(
    disc("30% 34%", "#e0a526", 17),
    disc("68% 50%", "#1f8a8a", 11),
    disc("100% 0%", "#f1e6c8", 22),
    "#0f1b3d",
  ),
  // A printed edition: cream paper, a ruled frame and one rule.
  Classical: Style.make({
    ...fill,
    background:
      "linear-gradient(#6b1f2a, #6b1f2a) 50% 40% / 30cqi 0.6cqi no-repeat, linear-gradient(#f3ead6, #f3ead6)",
    boxShadow:
      "inset 0 0 0 4cqi #f3ead6, inset 0 0 0 4.5cqi #6b1f2a, inset 0 0 0 5.6cqi #f3ead6, inset 0 0 0 6cqi #6b1f2a",
  }),
  // Homespun cloth, with one green stripe woven through.
  Folk: layers(
    "linear-gradient(#2f5d3a, #2f5d3a) 0 30% / 100% 10cqi no-repeat",
    lines(0, "rgb(138 90 43 / 0.28)", "3cqi", "6cqi"),
    lines(90, "rgb(138 90 43 / 0.28)", "3cqi", "6cqi"),
    "linear-gradient(#c9a878, #c9a878)",
  ),
  // A sound system's speaker, on three bands.
  Reggae: layers(
    "radial-gradient(circle at 50% 39%, #111111 0 5cqi, #2e2e2e 5cqi 6cqi, #111111 6cqi 12cqi, #2e2e2e 12cqi 13cqi, #111111 13cqi 18cqi, #3a3a3a 18cqi 19cqi, transparent 19.3cqi)",
    "linear-gradient(180deg, #1f7a3d 0 26%, #f2c230 26% 52%, #c8321e 52%)",
  ),
  // Glazed tiles, four triangles to a tile.
  Latin: layers(
    lines(0, "#f0d9a8", "0.8cqi", "25cqi"),
    lines(90, "#f0d9a8", "0.8cqi", "25cqi"),
    "conic-gradient(from 45deg, #c8553d 0 25%, #1fa3a3 25% 50%, #c8553d 50% 75%, #f0d9a8 75%) 0 0 / 25cqi 25cqi",
  ),
  // A page of ruled paper, with its margin.
  Spoken: layers(
    "linear-gradient(#c8553d, #c8553d) 14cqi 0 / 0.5cqi 100% no-repeat",
    "repeating-linear-gradient(180deg, transparent 0 8.5cqi, #9db0c4 8.5cqi 9cqi)",
    "linear-gradient(#ece9e2, #ece9e2)",
  ),
};

const mono = "ui-monospace, SFMono-Regular, Menlo, monospace";
const sans = "ui-sans-serif, system-ui, sans-serif";
const rounded = "ui-rounded, ui-sans-serif, system-ui, sans-serif";
const serif = "ui-serif, Georgia, serif";
// The face each family's name is printed in, from what the system has.
const types: Readonly<Record<GenreFamily, Style.Style>> = {
  Unknown: Style.make({ fontFamily: mono }),
  Electronic: Style.make({ fontFamily: mono }),
  Bass: Style.make({ fontFamily: sans, fontWeight: "800" }),
  Ambient: Style.make({ fontFamily: sans, fontWeight: "400", letterSpacing: "0.2em" }),
  HipHop: Style.make({ fontFamily: sans, fontWeight: "900" }),
  Soul: Style.make({ fontFamily: rounded }),
  Rock: Style.make({ fontFamily: sans, fontWeight: "800", fontStretch: "condensed" }),
  Metal: Style.make({ fontFamily: serif }),
  Pop: Style.make({ fontFamily: rounded, fontWeight: "800" }),
  Jazz: Style.make({ fontFamily: serif, fontStyle: "italic" }),
  Classical: Style.make({ fontFamily: serif, fontWeight: "400", letterSpacing: "0.16em" }),
  Folk: Style.make({ fontFamily: serif }),
  Reggae: Style.make({ fontFamily: sans, fontWeight: "800" }),
  Latin: Style.make({ fontFamily: serif }),
  Spoken: Style.make({ fontFamily: serif, fontWeight: "400" }),
};

const skin = {
  ground: Style.make({}).pipe(Style.when(forced, { background: "Canvas" })),
  // What crosses the ground while a track is read.
  reading: Style.make({
    ...fill,
    background:
      "linear-gradient(100deg, transparent 35%, rgb(191 243 255 / 0.16) 47%, rgb(255 244 196 / 0.2) 50%, rgb(255 208 230 / 0.16) 53%, transparent 65%)",
    backgroundSize: "200% 100%",
    backgroundPosition: "50% 0",
  }).pipe(Style.when(When.motionSafe, { animation: `${sheen} 1.4s linear infinite` })),
  // The genre's name stands on a flat plate along the foot, never on the pattern: the
  // plate and its ink are the two colours that have to be told apart.
  plate: Style.make({
    position: "absolute",
    left: "0",
    right: "0",
    bottom: "0",
    display: "block",
    boxSizing: "border-box",
    height: "22cqi",
    padding: "0 6cqi",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "center",
    background: plateColour,
    color: inkColour,
    fontSize: "clamp(7px, 9cqi, 15px)",
    fontWeight: "700",
    lineHeight: "22cqi",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  }).pipe(
    Style.when(small, { display: "none" }),
    Style.when(forced, { background: "Canvas", color: "CanvasText" }),
  ),
  // A fluorescent display's glow, red when something went wrong.
  readout: Style.make({
    ...fill,
    display: "grid",
    placeItems: "center",
    padding: "0 6cqi",
    overflow: "hidden",
    textAlign: "center",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: "clamp(7px, 9cqi, 15px)",
    fontWeight: "600",
    lineHeight: "1.2",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "#8ff7e0",
    textShadow: "0 0 4px rgb(143 247 224 / 0.55)",
  }).pipe(
    Style.when(state("Empty"), { opacity: "0.72" }),
    Style.when(state("Failed"), {
      color: "#ff6b5f",
      textShadow: "0 0 4px rgb(255 107 95 / 0.6)",
    }),
    Style.when(small, { display: "none" }),
    Style.when(forced, { color: "CanvasText", textShadow: "none" }),
  ),
  // A strip: a row as tall as the caller's box, the square at its head.
  strip: Style.make({
    display: "flex",
    alignItems: "center",
    gap: "8px",
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    minWidth: "0",
    minHeight: "24px",
    containerType: "size",
  }),
  stripWords: Style.make({
    display: "flex",
    flex: "1",
    flexDirection: "column",
    justifyContent: "center",
    gap: "max(1px, 4cqh)",
    minWidth: "0",
    fontFamily: sans,
    fontSize: "clamp(10px, 28cqh, 14px)",
    lineHeight: "1.2",
  }).pipe(
    Style.when(low, {
      flexDirection: "row",
      justifyContent: "flex-start",
      alignItems: "baseline",
      gap: "0.45em",
      fontSize: "clamp(10px, 48cqh, 13px)",
    }),
  ),
  // A card: the square, as wide as the caller's box, over its words.
  card: Style.make({
    display: "grid",
    gap: "8px",
    boxSizing: "border-box",
    width: "100%",
    minWidth: "0",
    containerType: "inline-size",
  }),
  cardWords: Style.make({
    display: "grid",
    gap: "2px",
    minWidth: "0",
    fontFamily: sans,
    fontSize: "clamp(11px, 6.5cqi, 15px)",
    lineHeight: "1.25",
  }),
  headline: Style.make({ ...cut, flex: "0 1 auto", fontWeight: "600" }).pipe(
    Style.when(state("Empty"), { opacity: "0.72" }),
  ),
  detail: Style.make({ ...cut, flex: "0 2 auto", opacity: "0.72" }).pipe(
    // On one line, a point stands between the title and the artist.
    Style.when(When.all(low, When.pseudoElement("::before")), {
      content: '"·"',
      marginRight: "0.45em",
    }),
  ),
  album: Style.make({ ...cut, fontSize: "0.9em", opacity: "0.6" }),
  picture: Style.make({
    ...fill,
    width: "100%",
    height: "100%",
    objectFit: "cover",
  }).pipe(Style.when(When.motionSafe, { animation: `${arrive} 120ms ease-out both` })),
};

// What is to be drawn, worked out once from the props and what was heard of the picture.
interface Drawn {
  readonly props: Props;
  readonly tags: Tags | undefined;
  readonly art: Art | undefined;
  readonly face: Face;
  readonly family: GenreFamily;
}
const drawing = (props: Props, heard: Model): Drawn => {
  const tags = tagsOf(props.status);
  const art = artOf(heard, tags?.picture);
  return {
    props,
    tags,
    art,
    face: faceOf(props.status, art),
    family: props.family ?? genreFamily(tags?.genre),
  };
};
// What every layout's outermost element says of itself, for styling and for tests.
const marks = ({ props, face, family, art }: Drawn) => ({
  "data-layout": props.layout,
  "data-state": props.status._tag,
  "data-face": face,
  "data-family": family,
  "data-art": art,
  title: hint(props.status),
});

const ground = <M>(h: Html.H<M>, family: GenreFamily) =>
  h.span
    .attrs({ "data-part": "ground", "aria-hidden": "true" })
    .pipe(css(grounds[family], skin.ground));

const plateFor =
  <M>(h: Html.H<M>, family: GenreFamily) =>
  (genre: string) =>
    h.span
      .attrs({ "data-part": "plate", "aria-hidden": "true" })
      .pipe(css(skin.plate, types[family]))
      .children(genre);
// The plate, for a track whose genre is what is drawn and has a name.
const plate = <M>(h: Html.H<M>, { family, tags, face }: Drawn) =>
  Option.fromUndefinedOr(tags?.genre).pipe(
    Option.filter(() => face === "Genre"),
    Option.map(plateFor(h, family)),
    Option.toArray,
  );

const crossing = <M>(h: Html.H<M>) =>
  h.span.attrs({ "data-part": "sheen", "aria-hidden": "true" }).pipe(css(skin.reading));
const sheenOver = <M>(h: Html.H<M>, status: SleeveStatus) =>
  Option.liftPredicate(status, (now) => now._tag === "Reading").pipe(
    Option.map(() => crossing(h)),
    Option.toArray,
  );

const shown = <M>(h: Html.H<M>, props: Props) =>
  h.span
    .attrs({ "data-part": "readout", "aria-hidden": "true" })
    .attr("data-state", props.status._tag)
    .pipe(css(skin.readout))
    .children(readout(props.status, props.legend));
// A cover's readout is all the words it has. Beside a strip or a card's square the
// words say it, so the square does not.
const readoutOn = <M>(h: Html.H<M>, props: Props) =>
  Match.value(props.layout).pipe(
    Match.when("Cover", () => [shown(h, props)]),
    Match.orElse(() => []),
  );

// Whatever names the square has spoken for the picture, so the picture says nothing.
const image =
  <M>(h: Html.H<M>) =>
  (src: string) =>
    h.img.attrs({ src, alt: "", decoding: "async", draggable: "false" }).pipe(css(skin.picture));
const picture = <M>(h: Html.H<M>, status: SleeveStatus, face: Face) =>
  Option.fromUndefinedOr(pictureOf(status)).pipe(
    Option.filter(() => face === "Art"),
    Option.map(image(h)),
    Option.toArray,
  );

// The square, in every layout: the ground, and over it whatever the track has.
const square = <M>(
  h: Html.H<M>,
  drawn: Drawn,
  said: Readonly<Record<string, string | undefined>>,
) => {
  const colours = genrePlates[drawn.family];
  return h.div
    .attrs({ "data-part": "square", ...said })
    .pipe(
      css(
        frame,
        squares[drawn.props.layout],
        Var.bind(plateColour, colours.plate),
        Var.bind(inkColour, colours.ink),
      ),
    )
    .children(
      ground(h, drawn.family),
      ...sheenOver(h, drawn.props.status),
      ...readoutOn(h, drawn.props),
      ...plate(h, drawn),
      ...picture(h, drawn.props.status, drawn.face),
    );
};

// A cover is one image, and says the whole of itself.
const cover = <M>(h: Html.H<M>, drawn: Drawn) =>
  square(h, drawn, {
    role: "img",
    "aria-label": drawn.props.label + ": " + spoken(drawn.props.status, drawn.art),
    ...marks(drawn),
  });

// Beside words, the square is an image of a track's artwork or of its want of any, and
// nothing at all when there is no track.
const squareNamed = ({ tags, art }: Drawn): Readonly<Record<string, string>> =>
  Option.match(Option.fromUndefinedOr(tags), {
    onNone: () => ({ "aria-hidden": "true" }),
    onSome: (known) => ({ role: "img", "aria-label": squareSaid(known, art) }),
  });

const line =
  <M>(h: Html.H<M>, status: SleeveStatus, name: string, style: Style.Style) =>
  (text: string) =>
    h.span.attrs({ "data-part": name, "data-state": status._tag }).pipe(css(style)).children(text);
const lineOf = <M>(
  h: Html.H<M>,
  status: SleeveStatus,
  name: string,
  style: Style.Style,
  text: string | undefined,
) => Option.toArray(Option.map(Option.fromUndefinedOr(text), line(h, status, name, style)));

// A strip has room for the title and the artist; a card for the album as well.
const worded = <M>(h: Html.H<M>, drawn: Drawn, layout: "Strip" | "Card") => {
  const { status, legend, label } = drawn.props;
  const said = words(status, legend);
  const styles = { Strip: [skin.strip, skin.stripWords], Card: [skin.card, skin.cardWords] }[
    layout
  ];
  const album = { Strip: undefined, Card: said.album }[layout];
  return h.div
    .attrs({ role: "group", "aria-label": label, ...marks(drawn) })
    .pipe(css(styles[0]))
    .children(
      square(h, drawn, squareNamed(drawn)),
      h.div
        .attr("data-part", "words")
        .pipe(css(styles[1]))
        .children(
          ...lineOf(h, status, "headline", skin.headline, said.headline),
          ...lineOf(h, status, "detail", skin.detail, said.detail),
          ...lineOf(h, status, "album", skin.album, album),
        ),
    );
};

const laid = <M>(h: Html.H<M>, drawn: Drawn) =>
  Match.value(drawn.props.layout).pipe(
    Match.when("Cover", () => cover(h, drawn)),
    Match.orElse((layout) => worded(h, drawn, layout)),
  );

export const Sleeve = Html.component({
  name: "Sleeve",
  props: Props,
  message: Message,
  events: SleeveEvent,
  model: Model,
}).make({
  init: (): Model => null,
  update: ($, message) =>
    Message.match(message, {
      Settled: ({ picture: settled, drawn }) =>
        $.set({ picture: settled, drawn }).emit(
          ...refusals(settled, drawn, pictureOf($.props.status)),
        ),
    }),
  subscriptions: ({ props }) =>
    Option.toArray(Option.map(Option.fromUndefinedOr(pictureOf(props.status)), loading)),
  view: (h, heard) => laid(h, drawing(h.props, heard)),
});
