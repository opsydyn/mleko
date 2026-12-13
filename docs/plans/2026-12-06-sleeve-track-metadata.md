# Plan: `Sleeve`, a track's artwork and tags, for effect-knobs

Section 7, the app, is built (2026-12-06) and uncommitted. A track load reads the file's
tags just before decoding (`tagsOf` in `apps/playground/src/track-load.ts`); a file
whose tags cannot be read loads without them and the reason is logged. The picture's
address is made in the track's own scope, so it is revoked when the next track takes
the deck. The Player and each deck's summary show a `Cover` sleeve beside the title
they already had, not the `Card` and `Strip` section 7 proposed: both places have a
large title of their own, and a Strip's text stops at 14px. The title is the tag's
where there is one, with the artist under it; the disc slot and the status line keep
the file's name. The demo's own tracks are tagged in `dj-demo.ts`. There is no new
"reading tags" load stage. `apps/playground/browser/sleeve.spec.ts` drives all of this
in Chrome with a tagged file it writes itself. Still untried: a file tagged by real
software, and forced-colours mode.

Step 5 is built too (2026-12-06): `packages/audio/src/genres.ts`, `id3.ts` and
`id3.test.ts`, and `apps/playground/src/genre-families.test.ts`, which holds all 192
standard genre names to the family each is drawn as. Two things differ from section 3.
A name after a genre reference wins over the reference ("(4)Eurodisco" is Eurodisco,
not Disco), since it is what the track was called. And genre 133 is "Afro-Punk", as
today's taggers give it. The list of 192 was written from memory and has not been
checked against an outside reference.

Step 6 is built as well (2026-12-06): `packages/audio/src/track-tags.ts` and its test,
with `readTags`, `pictureUrl`, `TagFailure` and the `TrackTags` type exported from
`@mleko/audio`. Steps 1 to 6 are the whole of this plan's library and parser work; what
is left is section 7, the app, which waits for its own go-ahead. Still untried: a file
tagged by real software.

Status: steps 1 to 4 of section 6 are built and uncommitted (2026-12-06), so the
library part is complete bar the user's review of the look. Step 4 added the README
section, the changelog entry, the navigation link, and two sleeves in the pack-check
fixture. The story is a page of its own at `/sleeve`, like Surfaces and Mods, not an
entry in `stories.ts`: it has too many variants for the single-control stage. Not done:
the message-sequence property test (the picture's state is now one message and a
comparison, covered by `artOf`'s unit test and three play tests) and a mutation run.
 Step 3 drew
all 15 genre faces and added the Strip and Card layouts; the showcase page at `/sleeve`
now shows every state, face, size and layout. What step 2 says below about 13 families
wearing the neutral ground, and about `year`, no longer holds.

- Step 1: `packages/effect-knobs/src/genre.ts` and `genre.test.ts`. The keyword lists
  there are the ones to trust; they grew a little past the table in section 2 while the
  standard ID3 names were worked through. All 15 plate and ink pairs measure 7:1 or better.
- Step 2: `sleeve.ts` and `sleeve.test.ts`, the Cover layout, with the neutral face and
  the Electronic one; the other 13 families wear the neutral ground under their own
  plate until step 3. A first, unfinished showcase page at `/sleeve`
  (`apps/showcase/src/pages/sleeve.astro`, `stage/sleeve.ts`, and artwork drawn for it
  in `public/sleeves/`), not yet linked from the navigation.
- One change from the design below: the picture's state does not come from the
  `<img>`'s own `load` and `error` events. effect/ui has an image loader
  (`HtmlImages.Images`) with a test double (`TestImages`), and its own `Avatar` uses it
  the same way. `Sleeve` loads the picture out of sight through a subscription keyed on
  the address, and draws the `<img>` only once it has loaded. So the message is
  `Settled { picture, drawn }`, the two risks about `<img>` events are gone, and a new
  address interrupts the old load. `year` is left off the tags until a layout shows it,
  and `Failed` carries no `name`.

Every later step waits for the user's go-ahead.

The request (2026-12-06): "lets plan an mps meta data component for our library, we will
bring it into the main app after it is complete with variants, we want a web native
capability to show album artwork, if no artwork fallback to the genre with an appropriate
css styled background to represent the genre".

Read for this plan: `packages/effect-knobs/src/{slot,jog,lcd,decide,index}.ts`,
`slot.test.ts`, `properties.test.ts`, `mounts.dom.test.ts`, `controls.play.test.ts`,
`BACKLOG.md`; `packages/audio/src/local-track.ts`; `apps/playground/src/{track-load,
dj-controls,first-light}.ts`; `apps/showcase/src/{stories.ts,stage/stage.ts}`.

## Summary

| Question                        | Recommendation                                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Component                       | `Sleeve`, in `packages/effect-knobs/src/sleeve.ts`. Display only. It takes tags that are already parsed.    |
| Why a component, not a function | It keeps one piece of state: whether the picture it was given could be drawn. `Lcd` and `Meter` keep none.  |
| Layouts                         | `Cover` (the square alone), `Strip` (a thumbnail and one or two lines), `Card` (the square over its text)   |
| Sizes                           | None named. Like `Slot`, it fills the caller's box and scales by container units.                           |
| Fallback                        | 14 genre families and a neutral one, each a CSS-only background with the genre named on a plate             |
| Genre mapping                   | `genreFamily(name)` in the library, a pure ordered keyword match. Numeric codes are resolved by the parser. |
| Parser                          | A new, dependency-free ID3 reader in `@mleko/audio` (`packages/audio/src/id3.ts`)                           |
| New dependencies                | None                                                                                                        |
| App                             | A follow-up, after the library part is complete: the Player and the DJ desk's deck summaries                |

There is no browser API that hands back an MP3's tags or picture. "Web native" here means
the platform's own parts and no library: `Blob.slice`, `DataView`, `TextDecoder`,
`URL.createObjectURL` and an `<img>`.

## Change contract

In scope, in this order:

1. `Sleeve`, `SleeveStatus`, `SleeveEvent`, `genreFamily` and `genreFamilies` in the
   library, with unit, property and play tests, and a showcase story that shows every
   variant.
2. The ID3 reader in `@mleko/audio`, with unit and property tests.
3. Later, and only once 1 is complete: the Player and the DJ desk use both.

Out of scope: M4A, FLAC and Ogg tags (the app's slot accepts MP3 only); compressed or
encrypted ID3 frames; a tag appended at the end of a file; lyrics, chapters and ratings;
writing tags; fetching artwork from the network; pressing the sleeve to enlarge it.

Done means: `bun run check` passes; the story shows every layout, face and state; the
contrast test passes for every family; the reader's properties hold; and screenshots of
the story at four sizes are shown to the user.

## 1. The component

### Name

`Sleeve`: what a record or a disc comes in, and where its artwork is printed. It says
nothing of a maker. `Cover` is the name of one of its layouts, so the component is not
called that.

### Props, events and state

Written as `slot.ts` is: `Html.component`, `Schema` props, a `UiSchema.TaggedEnum`
status, pleat styles, `data-*` attributes for state.

```ts
export const genreFamilies = [
  "Electronic",
  "Bass",
  "Ambient",
  "HipHop",
  "Soul",
  "Rock",
  "Metal",
  "Pop",
  "Jazz",
  "Classical",
  "Folk",
  "Reggae",
  "Latin",
  "Spoken",
  "Unknown",
] as const;
export type GenreFamily = (typeof genreFamilies)[number];

/** A track's tags, as the caller read them. Only `name` is required. */
const Tags = Schema.Struct({
  /** What to call the track when it has no title: its file name without the extension. */
  name: Schema.String,
  title: Schema.optionalKey(Schema.String),
  artist: Schema.optionalKey(Schema.String),
  album: Schema.optionalKey(Schema.String),
  /** The genre as the tag names it, e.g. "Deep House". Not a numeric code. */
  genre: Schema.optionalKey(Schema.String),
  year: Schema.optionalKey(Schema.String),
  /** The artwork's address: an object URL, or any URL an `<img>` can load. */
  picture: Schema.optionalKey(Schema.String),
});

export const SleeveStatus = UiSchema.TaggedEnum({
  Empty: {},
  // The tags are being read. `name` is what is going in, if the caller knows it.
  Reading: { name: Schema.optionalKey(Schema.String) },
  Tagged: { tags: Tags },
  // The file could not be read at all. A file with no tags is not a failure: it is
  // `Tagged` with a name and nothing else.
  Failed: { reason: Schema.String, name: Schema.optionalKey(Schema.String) },
});

const Props = Schema.Struct({
  /** What the sleeve is of, for assistive technology, e.g. "Deck A track". */
  label: Schema.String,
  layout: Schema.Literals(["Cover", "Strip", "Card"]),
  status: SleeveStatus,
  /** What an empty sleeve says, e.g. "NO DISC". */
  legend: Schema.optionalKey(Schema.String),
  /** The family to draw, when the caller knows better than the genre's name. */
  family: Schema.optionalKey(Schema.Literals(genreFamilies)),
});

export const SleeveEvent = UiSchema.TaggedEnum({
  // The picture at this address could not be drawn. The sleeve has fallen back to the
  // genre. Reported once for each address.
  Refused: { picture: Schema.String },
});
```

The picture is a URL string, not a `Blob`. The object URL's lifetime belongs to whoever
made it, and a component has no scope of its own to revoke it in. A string also keeps
the props plain data, which `Schema` and `HtmlScene` want.

Internal message and model:

```ts
const Message = UiSchema.TaggedEnum({
  Drawn: { picture: Schema.String }, // the <img> fired load
  Broke: { picture: Schema.String }, // the <img> fired error
});
// The last picture heard from, and what became of it.
const Model = Schema.NullOr(Schema.Struct({ picture: Schema.String, drawn: Schema.Boolean }));
```

The model names the address it is about. A `Drawn` or `Broke` for an address the props no
longer carry is ignored, and a new address starts again as pending, so a slow picture
from the last track can never be shown or blamed on the next.

### What is drawn

The genre face is always drawn. The picture, when there is one, lies over it at zero
opacity until it loads, then fades in (120 ms, `When.motionSafe` only). So there is no
empty flash while a large picture decodes, and a broken picture leaves what was already
there.

| `data-face` | When                                                          | Shows                                                   |
| ----------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| `Art`       | `Tagged`, a picture, and it loaded                            | The picture, `object-fit: cover`, in a square           |
| `Genre`     | `Tagged` and no picture, a pending picture, or one that broke | The family's background and the genre's name on a plate |
| `Blank`     | `Empty`, `Reading`, `Failed`                                  | The neutral face; the legend, a shimmer, or "ERROR"     |

Attributes on the root, for styling and for tests: `data-layout`, `data-state` (the
status tag), `data-face`, `data-family`, and `data-art` (`Pending`, `Drawn` or `Broke`,
only when a picture was given).

A genre the library does not know is still named: `Unknown` draws the neutral face with
the tag's own word on the plate ("Soundtrack"). A track with no genre at all draws the
neutral face with no plate; `Strip` and `Card` still show its name.

### Variants

Layouts:

- **Cover.** The square and nothing else. For a tile, a deck's corner, a list row.
- **Strip.** A square thumbnail at the left, the height of the box, then the title, with
  the artist under it when the box is at least 40px tall, otherwise "Title · Artist" on
  one line. Text truncates with an ellipsis, and the root's `title` carries the whole of
  it, as `Slot` does.
- **Card.** The square on top, then title, artist, and album with year. For the Player.

Sizes come from the caller's box (`containerType: size`, sizes in `cqi` and `cqh`, with
`clamp` floors, as `Slot`). The story shows Cover at 32, 64, 128 and 256px, Strip at 24,
40 and 64px tall, and Card at 160 and 280px wide. Below 48px the plate's text is not
drawn (the background still is, and the label still says the genre).

States, each shown in the story:

| State                     | Looks like                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------- |
| Empty                     | Neutral face, dimmed, the legend in the library's readout type                     |
| Reading                   | Neutral face with the disc sheen travelling across it (still under reduced motion) |
| Tagged, picture           | The picture                                                                        |
| Tagged, picture pending   | The genre face                                                                     |
| Tagged, picture broke     | The genre face; `Refused` is emitted                                               |
| Tagged, no picture, genre | One of 14 families                                                                 |
| Tagged, unknown genre     | Neutral face, the genre's own word on the plate                                    |
| Tagged, no genre          | Neutral face, no plate                                                             |
| Tagged, no tags at all    | As "no genre"; the text is the file's name                                         |
| Failed                    | Neutral face, "ERROR" in the readout's red; the reason in `title` and in the label |

The frame is the library's own: a 2px radius, an inner highlight and a drop shadow, like
a card standing in a recess. `Sleeve` draws no panel round itself; the caller sets it in
an `Inset` or on a `Panel`.

## 2. Genre families

### Mapping a genre's name to a family

`genreFamily(name: string | undefined): GenreFamily`, pure, total, exported, in
`packages/effect-knobs/src/genre.ts`.

1. Normalise: NFKD, drop combining marks, lower-case, turn `&` into " and ", turn every
   run of non-alphanumerics into one space, trim. So "R&B", "r and b" and "R'n'B" need
   only a few spellings between them, and "Drum & Bass" and "drum n bass" are covered.
2. Walk the rules below in order, twice. A rule matches when one of its keywords appears
   as a whole word or run of whole words. The first pass tries only the keywords of two
   or more words, so a phrase always beats a single word: "garage rock" is Rock though
   "garage" alone is Bass. The second pass tries the single words. The first match wins.
3. Nothing matches, or no name: `Unknown`.

The order settles the ambiguous ones, and each of these is a test case: "Trip-Hop" is
Ambient and never HipHop; "Dubstep" is Bass and never Reggae; "Rhythm and Blues" is
Soul before Jazz sees "blues"; "Acid Jazz" and "Jazz+Funk" are Jazz;
"Synthpop" and "Electropop" are Pop; "Folk-Rock" and "Country Rock" are Folk; "Hardcore
Techno" is Electronic and "Hardcore" alone is Metal; "Industrial" is Metal.

| #   | Family     | Keywords (after normalising)                                                                                                                                                                         |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Spoken     | speech, spoken, audiobook, audio book, podcast, comedy, humour, humor, audio theatre, satire, interview                                                                                              |
| 2   | Bass       | drum and bass, drum n bass, dnb, jungle, dubstep, breakbeat, breaks, big beat, grime, garage, bass, footwork, leftfield                                                                              |
| 3   | Ambient    | ambient, downtempo, chillout, chill out, chill, new age, trip hop, lounge, meditative, space, illbient, drone, dream                                                                                 |
| 4   | Pop        | synthpop, electropop, pop, top 40, k pop, j pop, britpop, showtunes, musical, bubblegum                                                                                                              |
| 5   | Electronic | techno, house, trance, electro, electronic, electronica, edm, dance, club, rave, acid, idm, eurodance, euro techno, goa, psytrance, hardcore techno, terror, gabber, disco house, minimal, synthwave |
| 6   | HipHop     | hip hop, hiphop, rap, trap, gangsta, turntablism, freestyle, crunk                                                                                                                                   |
| 7   | Soul       | soul, funk, r and b, rnb, r n b, rhythm and blues, rhythmic soul, disco, motown, gospel, neo soul, boogie, slow jam                                                                                  |
| 8   | Reggae     | reggae, dub, ska, dancehall, dance hall, rocksteady, ragga                                                                                                                                           |
| 9   | Latin      | latin, salsa, samba, bossa, bossa nova, tango, merengue, cumbia, flamenco, reggaeton, afrobeat, afro, world, worldbeat, ethnic, tribal, native american, polka, celtic fusion                        |
| 10  | Jazz       | jazz, acid jazz, jazz funk, blues, swing, bebop, big band, fusion, dixieland, ragtime, cabaret                                                                                                       |
| 11  | Classical  | classical, opera, baroque, chamber, symphony, symphonic, sonata, orchestral, choral, chorus, chanson, instrumental classical, a cappella                                                             |
| 12  | Folk       | folk, country, bluegrass, acoustic, singer songwriter, americana, celtic, national folk, southern rock, country rock, folk rock, bard                                                                |
| 13  | Metal      | metal, thrash, grindcore, death, black metal, doom, industrial, hardcore, noise, gothic, darkwave, ebm                                                                                               |
| 14  | Rock       | rock, alternative, indie, punk, grunge, shoegaze, psychedelic, garage rock, symphonic rock, new wave, emo, post punk, surf, rock and roll, oldies                                                    |
| 15  | Unknown    | everything else, including "Other", "Soundtrack", "Game", "Anime", "Christmas" and no genre                                                                                                          |

Pop is above Electronic so that "Dance Pop" lands in Pop; that is intended. Where a
single word would send a phrase the wrong way, the phrase is a keyword of the right
family ("acid jazz", "jazz funk", "dance hall", "symphonic rock"), and the test table
pins each one.

Numeric codes never reach the library. The parser turns `(17)`, `17` and ID3v1's genre
byte into "Rock" from the standard list of 192 names (0 to 79 from ID3v1, 80 to 191 from
Winamp), and `RX` and `CR` into "Remix" and "Cover". The list is format knowledge, so it
lives with the format; the families are how things look, so they live with the look.

So that the two cannot drift apart without anyone seeing, the app (which depends on
both) gets one test: every one of the 192 standard names goes through `genreFamily`, and
the result is compared with a table in the test. Names that are meant to be `Unknown`
are listed there by name.

### CSS treatments

Every treatment is gradients only: no images, no web fonts, no SVG filters. Sizes are in
`cqi` so a pattern keeps its proportions at any size. The pattern is `aria-hidden`.

The genre's name does not sit on the pattern. It sits on a **plate**: a solid band along
the foot of the square, 22cqi tall, like a spine label, in one flat colour. The ink and
the plate are the only two colours that have to contrast, and both are constants, so the
contrast can be tested (see Accessibility). The name is upper-case, letter-spaced 0.08em,
`clamp(7px, 9cqi, 15px)`, one line with an ellipsis.

| Family     | Ground and pattern                                                                                                                                                                                                                         | Plate / ink           | Type stack                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- | ------------------------------------------------------------------ |
| Electronic | `#0b0d1a`. A grid: two `repeating-linear-gradient`s (0deg and 90deg) of 1px `#39e6ff` at 35% every 12.5cqi. A `radial-gradient` glow, `#ff3ea5` at 55% to transparent, from the bottom centre, 80cqi wide.                                 | `#0b0d1a` / `#eaffff` | `ui-monospace, Menlo, monospace`                                   |
| Bass       | `#120818`. `repeating-radial-gradient` at the bottom-left corner: rings 7cqi wide, `#120818` and `#3d1466`, each with a 0.6cqi line of `#c6ff3d`. A speaker cone seen from its corner.                                                     | `#120818` / `#c6ff3d` | `ui-sans-serif, system-ui`, 800                                    |
| Ambient    | `#101827`. Three soft `radial-gradient` pools, no hard stop anywhere: `#2c7a7b` at 25% 30%, `#3b3f8f` at 75% 35%, `#b46a8c` at 55% 85%, each fading out by 60cqi.                                                                          | `#101827` / `#d8f3f0` | `ui-sans-serif, system-ui`, 300                                    |
| HipHop     | `#111111`. A 135deg `linear-gradient` in hard-stopped blocks: `#f2b61b` to 38%, `#111` to 62%, `#c8321e` after. A halftone corner: `radial-gradient` dots of `#111`, 1.4cqi on a 4cqi grid, masked to the top right.                       | `#111111` / `#f2b61b` | `ui-sans-serif, system-ui`, 900                                    |
| Soul       | `repeating-conic-gradient` from 50% 100%: 15deg wedges, `#d9641e` and `#e8a917`. Over it a `radial-gradient` sun at the bottom centre, `#4a2412` to 18cqi, then transparent.                                                               | `#4a2412` / `#ffe2a8` | `ui-rounded, system-ui`, 700                                       |
| Rock       | A 115deg split: `#17171a` to 55%, `#b3201b` after. Over it grille cloth: `repeating-linear-gradient(90deg)` of white at 7%, 1px in every 3px.                                                                                              | `#17171a` / `#f4efe6` | `ui-sans-serif, system-ui`, 800, condensed where the system has it |
| Metal      | `#0d0d0f`. Brushed steel: a `conic-gradient` of `#3a3d42`, `#8d9299`, `#2a2c30`, `#b9bec5`, `#3a3d42` at 30% opacity. Chevrons: two `repeating-linear-gradient`s at 60deg and -60deg, `#000` at 45%, 2cqi in 9cqi.                         | `#0d0d0f` / `#e6e8eb` | `ui-serif, Georgia, serif`, 700                                    |
| Pop        | `#ff5fa2`. Polka dots: `radial-gradient` circles of white at 85%, 4cqi across on a 16cqi grid, with a second grid offset by half. A `#ffd23f` band across the top-right corner at 45deg, 20cqi wide.                                       | `#ffffff` / `#3a0a24` | `ui-rounded, system-ui`, 800                                       |
| Jazz       | `#0f1b3d`. Three hard-edged shapes from `radial-gradient`s with hard stops: an `#e0a526` circle 34cqi across at 30% 32%, a `#1f8a8a` circle 22cqi at 68% 48%, and an `#f1e6c8` quarter circle at the top right.                            | `#0f1b3d` / `#f1e6c8` | `ui-serif, Georgia, serif`, italic                                 |
| Classical  | `#f3ead6`. A double hairline frame from two inset `box-shadow`s in `#6b1f2a`, 4cqi and 6cqi in, and one horizontal rule across the middle, 30cqi wide.                                                                                     | `#f3ead6` / `#6b1f2a` | `ui-serif, Georgia, serif`, small caps                             |
| Folk       | `#c9a878`. A weave: `repeating-linear-gradient`s at 0deg and 90deg of `#8a5a2b` at 25%, 3cqi in every 6cqi, so the crossings are darker. A `#2f5d3a` band 10cqi tall, a third of the way down.                                             | `#2f2416` / `#f3e3c3` | `ui-serif, Georgia, serif`                                         |
| Reggae     | Three horizontal bands: `#1f7a3d`, `#f2c230`, `#c8321e`. In the middle a speaker: `radial-gradient` rings of `#111` and `#2a2a2a` 36cqi across, with a `#111` dust cap.                                                                    | `#111111` / `#f2c230` | `ui-sans-serif, system-ui`, 800                                    |
| Latin      | Tiles on a 25cqi grid: a `conic-gradient` giving each tile four triangles in `#c8553d`, `#1fa3a3`, `#f0d9a8` and `#c8553d`, with a 0.8cqi `#f0d9a8` grout line from two linear gradients.                                                  | `#3a1710` / `#f0d9a8` | `ui-serif, Georgia, serif`, 700                                    |
| Spoken     | `#ece9e2`. Ruled paper: `repeating-linear-gradient` lines of `#9db0c4`, 0.5cqi in every 9cqi, and one vertical `#c8553d` margin line at 14cqi.                                                                                             | `#ece9e2` / `#1f2a36` | `ui-serif, Georgia, serif`                                         |
| Unknown    | The library's graphite, `linear-gradient(180deg, #2b2d31, #17181b)`. A disc's surface: faint `repeating-radial-gradient` rings from the centre, white at 4%, and the rainbow that `Slot`'s disc edge throws, as a `conic-gradient` at 10%. | `#17181b` / `#8ff7e0` | The readout's monospace                                            |

Every ink and plate pair above is chosen for at least 7:1. The numbers are to be
computed in the test, not trusted from this table; a pair that misses is changed before
it is built.

Under `forced-colors: active` the patterns go and the plate takes `Canvas` and
`CanvasText`. Nothing in the fallback moves, so reduced motion needs nothing here; only
the Reading sheen and the picture's fade are gated on `When.motionSafe`.

The red, gold and green of Reggae is the obvious signal and also a cliché; see the open
questions.

## 3. The metadata parser

### Where it lives

In `@mleko/audio`, as `packages/audio/src/id3.ts` (pure), `genres.ts` (the 192 names)
and `track-tags.ts` (the Effect shell).

- It is not a control, and the library is a library of controls. A consumer of the
  library may get its tags from a server, a database or the Media Session; `Sleeve`
  should not care.
- `@mleko/audio` already owns everything else about a local file (`local-track.ts`,
  the decode, tempo and beat grid), and the app already depends on it.
- The package is private, so the reader's shape can change freely while it settles.
- It is written in idiomatic Effect at its edges, per ADR 0006, and the byte loop stays
  imperative, as the hot loops there do.

No dependency. `music-metadata` reads dozens of formats the app does not accept and is
several hundred kilobytes; `jsmediatags` is unmaintained. A reader for one format is
about 300 lines, and writing it is what makes the edge cases below testable.

### Shape

```ts
export interface TrackTags {
  readonly title?: string;
  readonly artist?: string;
  readonly album?: string;
  readonly genre?: string;          // a name, never a code
  readonly year?: string;           // four digits
  readonly picture?: { readonly type: PictureType; readonly bytes: Uint8Array };
}
type PictureType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

/** Total: any bytes give tags, possibly none. Never throws. */
export const readId3v2: (tag: Uint8Array) => TrackTags;
export const readId3v1: (last128: Uint8Array) => TrackTags;

/** Reads only the tag's bytes from the file, not the audio. */
export const readTags: (file: Blob) => Effect.Effect<TrackTags, TagFailure>;

/** An object URL for the picture, revoked when the scope closes. */
export const pictureUrl: (
  picture: NonNullable<TrackTags["picture"]>,
) => Effect.Effect<string, never, Scope.Scope>;
```

`readTags` reads the first 10 bytes with `file.slice(0, 10).arrayBuffer()`, works out
the tag's size, reads that much and no more, and reads the last 128 bytes only if the
ID3v2 tag left a field empty. A 12 MB track with a 300 kB tag costs a 300 kB read.

### Formats and edge cases

| Case                          | What the reader does                                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header                        | "ID3", major version 2, 3 or 4, flags, and a 28-bit synchsafe size. Any other version, or no "ID3": no ID3v2 tags.                                                                                                  |
| ID3v2.2                       | Three-letter frames with three-byte sizes: `TT2`, `TP1`, `TAL`, `TCO`, `TYE`, `PIC`. The header's compression bit means the tag is skipped, as the spec says.                                                       |
| ID3v2.3                       | Four-letter frames, plain 32-bit sizes, two flag bytes. `TIT2`, `TPE1`, `TALB`, `TCON`, `TYER`, `APIC`. An extended header is skipped by its own size.                                                              |
| ID3v2.4                       | Synchsafe frame sizes; `TDRC` for the year (its first four digits); an extended header whose size includes itself; a footer, which changes nothing read from the front. A frame's data-length indicator is skipped. |
| v2.4 frames with plain sizes  | Old iTunes wrote them. If a size read as synchsafe does not land on a frame ID, padding or the tag's end, and read as plain it does, the plain reading is used.                                                     |
| Unsynchronisation             | `FF 00` becomes `FF`. In v2.2 and v2.3 over the whole tag before frames are read; in v2.4 frame by frame, where the frame's flag says so.                                                                           |
| Compressed or encrypted frame | Skipped, by its flags. The rest of the tag is still read.                                                                                                                                                           |
| Text encodings                | Byte 0: Latin-1 (decoded as windows-1252, which is what such tags hold in practice). 1: UTF-16 with a byte-order mark, little-endian if it has none. 2: UTF-16BE. 3: UTF-8. 2 and 3 are accepted in v2.3 as well.   |
| Text clean-up                 | Trailing NULs and white space are dropped. A v2.4 frame with several NUL-separated values gives its first. An odd byte at the end of UTF-16 is dropped. An unknown encoding byte drops the frame.                   |
| `TCON`                        | "(17)", "(17)Rock", "(4)(17)", "17", "((not a code)", "RX", "CR" and NUL-separated lists. The first genre that resolves is the genre. A code above 191 is no genre.                                                 |
| `APIC` and `PIC`              | Encoding, MIME type (or v2.2's three-letter format), picture type, a description terminated in the encoding's own width, then the data. Front cover (type 3) is preferred, then "other" (0), then the first found.  |
| Picture's type                | Decided by the data's first bytes (JPEG, PNG, GIF, WebP), never by the tag's MIME string, which is often wrong ("image/jpg", "JPG", empty). Anything else, SVG included, is no picture.                             |
| A picture that is a link      | MIME type `-->` means the data is a URL. It is ignored: a file is never allowed to make the page fetch something.                                                                                                   |
| Large tags                    | The declared size is cut to the file's own length. Over 16 MiB, the tag is not read. A picture over 10 MiB is no picture. Both limits are constants with tests.                                                     |
| Malformed tags                | Reading stops at the first frame whose ID is not `A-Z0-9`, whose size is zero, or which runs past the tag; what was read before it is kept. Padding (a zero byte where an ID should start) ends the tag quietly.    |
| ID3v1                         | "TAG" 128 bytes from the end: title, artist and album at 30 bytes each, year at 4, and a genre byte (255 is none). Latin-1. It fills only what ID3v2 left empty.                                                    |
| No tags                       | Empty `TrackTags`. Not a failure.                                                                                                                                                                                   |
| The file cannot be read       | `TagFailure`, with the browser's reason.                                                                                                                                                                            |

The picture's bytes are copied out of the tag's buffer, so keeping a picture does not
keep the whole tag alive.

### Object-URL lifetime

`pictureUrl` is `Effect.acquireRelease(createObjectURL, revokeObjectURL)`. The scope is
the track's: the same one that holds the deck's audio nodes in `makeTrack`. When a deck
takes a new track, the new URL is made and handed to `Sleeve` first, and the old scope
closes after, so the `<img>` never points at a revoked address. An address revoked early
would show as a broken picture, which `Sleeve` survives (it falls back and emits
`Refused`), but the order above avoids it.

### Tests

The tests carry a small tag **writer**, used only by tests: given a version, frames, an
encoding and whether to unsynchronise, it produces the bytes. The reader is then tested
against it.

- Examples, one per row of the table above, written first.
- Properties (fast-check, from `Schema` where there is one, as `properties.test.ts`):
  - round trip: for any title, artist, album and year, any of the four encodings the
    version allows, any of the three versions, unsynchronised or not, `read(write(x))`
    gives `x` back;
  - totality: `readId3v2` returns for any bytes at all;
  - damage: a valid tag cut short at any byte, or with any one byte changed, still
    returns, and never returns a picture larger than the limit;
  - unsynchronisation: undoing it after doing it is the identity;
  - genre: every code from 0 to 191, in each of its spellings, gives its name.
- Pictures in tests are made for the purpose: a few pixels of PNG written by `pngjs`
  (already a dev dependency), and hand-written JPEG, GIF and WebP headers for the
  type check. No real cover is committed.
- `readTags` against a `Blob` in happy-dom, with a spy showing it never reads the audio.
- `moon run audio:mutants` afterwards, advisory, as for the rest of the package.

The writer proves the reader agrees with the spec as we read it, not with real taggers.
See the open question on a real-encoder fixture.

## 4. Accessibility

- **Cover.** The root is `role="img"`, and its `aria-label` is the whole of it in words:
  the label, then the track, then what is drawn. "Deck A track: Night Signal by Kestrel,
  from Low Tide. Artwork." or "… No artwork. Genre: Techno." The `<img>` inside has
  `alt=""`, since the root already speaks for it.
- **Strip and Card.** The root is `role="group"` with the label. The title, artist and
  album are real text, read as text. The square is `role="img"` with "Artwork for Low
  Tide" (the album, or the title when there is none), or "No artwork. Genre: Techno".
- **States.** Empty says the legend. Reading says "Reading" and the name. Failed says
  "Failed:" and the reason.
- The pattern, the plate's text (the label already says the genre) and the sheen are
  `aria-hidden`.
- **Not a live region.** In the app the `Slot` beside it already says what was loaded,
  and two announcements for one load is worse than one. A caller who needs one wraps it.
- **Contrast.** `genre.test.ts` computes the WCAG contrast of each family's ink on its
  plate and requires 7:1, since the text is small. The readout colours used for Empty
  and Failed are checked against the neutral ground the same way.
- **Truncation.** Anything cut short is whole in the root's `title`.
- **Forced colours and reduced motion.** As in section 2.
- **Not focusable.** It does nothing when pressed, so it takes no tab stop.

## 5. Tests for the component

- **`genre.test.ts`.** The ambiguous names listed in section 2, one assertion each. A
  property: `genreFamily` returns a member of `genreFamilies` for any string, and gives
  the same answer whatever the case, punctuation or accents of a known name. The
  contrast check.
- **`sleeve.test.ts`** (`HtmlScene`, as `slot.test.ts`):
  - each status sets `data-state`, `data-face`, and the label and text it should;
  - a picture starts `data-art="Pending"` with the genre face; firing `load` on the
    `<img>` gives `Drawn` and the `Art` face; firing `error` gives `Broke`, the genre
    face, and `SleeveEvent.Refused`, once;
  - a new picture starts pending again, and a `load` or `error` for the old address
    changes nothing;
  - `family` overrides the genre's own family; an unknown genre is named on the neutral
    face; no genre draws no plate;
  - each layout's roles and labels, as in section 4.
- **`properties.test.ts`.** For any sequence of `Drawn` and `Broke` messages with any
  addresses, against any props: the `Art` face is shown only if the last message about
  the current picture was `Drawn`, and `Refused` is emitted at most once per address.
- **`controls.play.test.ts`** (`HtmlPlay`). A parent that swaps tracks: the picture's
  state does not leak from one track to the next.
- **Showcase.** A `Sleeve` story in `apps/showcase/src/stories.ts` and a stage in
  `stage/stage.ts`: a control to pick the layout, the state and the family; a wall of
  all 15 faces; the size ladder. Its artwork is three or four abstract SVG covers drawn
  for the story, with made-up titles ("Night Signal", "Slipstream", as the tests already
  use), in `apps/showcase/public/`. One address is broken on purpose, to show the
  fallback. The story uses every export, which also keeps fallow quiet.
- **Browser.** The showcase has no browser suite of its own today; it is built by
  `bun run check` and looked at. So: the story is opened in the browser pane at build
  time and screenshots at each size are the evidence; `Sleeve` is added to the
  pack-check fixture, which already drives a built page in Chrome; and the real
  end-to-end test (a tagged MP3 dropped on a deck) comes with the app work, in
  `apps/playground/browser`.

## 6. Order of work

Each step starts with its failing tests. Steps 1 to 4 are the library; 5 and 6 the
parser, which touches no file the library steps touch and can be done alongside.

1. `genre.ts`: the families, `genreFamily`, the palette constants, the contrast test.
2. `sleeve.ts`, Cover only: statuses, the picture's state, labels, events. The neutral
   face and one family, to prove the shape.
3. The other 13 families, then Strip and Card.
4. The showcase story, the pack-check fixture, `README.md`, `CHANGELOG.md`, the
   `index.ts` exports; `bun run check`; screenshots. **The library part is complete
   here**, and this is where the user reviews the look.
5. `genres.ts` and `id3.ts`: the writer, the examples, the properties, then the reader.
6. `track-tags.ts`: `readTags` and `pictureUrl`.
7. The app (section 7), as its own piece of work with its own go-ahead.

## 7. Into the Mleko app, afterwards

Not part of this work. Written down so the library's shape is checked against its use.

- **Loading.** `first-light.ts`'s load steps gain "reading tags" beside "decoding". The
  tags are read from the same `File`, alongside the decode, and a failure to read them
  never fails the load: the deck gets a `Sleeve` with the file's name.
- **State.** `TrackLoad.Ready` and the deck's props carry the tags. `titleOf` stays as
  the fallback name; a tag's title is preferred where a title is shown, including in the
  `Slot`'s readout.
- **Player.** A `Card` beside the two slots in `.player-sources`.
- **DJ desk.** `summary()` in `dj-controls.ts` shows a `Strip` in place of its own title
  and file-name lines; the Tall layout, which has less room, shows a `Cover`.
- **The demo decks** (`dj-demo.ts`) get made-up tags and no picture, so the desk shows
  the genre faces out of the box.
- **The mapping test** between the 192 standard names and the families (section 2).
- **Browser test.** A small tagged MP3 dropped on a deck: the sleeve shows the picture;
  one without a picture shows its genre.
- **A possible extra:** `navigator.mediaSession.metadata`, so the system's own media
  controls show the same title and artwork. It is a web-native use of the same tags.

## Risks and things not yet verified

- **Whether `HtmlScene` can fire `load` and `error` on an `<img>`.** It fires
  `dragenter` on a label in `slot.test.ts`, so probably. If not, the picture's state is
  tested through `update` directly and in the play test.
- **A picture that has loaded before its handler is attached.** An object URL can load
  very fast. If effect/ui sets `src` before the handlers, a `load` could be missed and
  the picture would stay invisible. To be checked in a browser in step 2; the remedy is
  attribute order, or reading `img.complete` on mount.
- **Very large artwork.** A 3000px cover decoded for a 40px thumbnail costs memory.
  `decoding="async"` is set. Downscaling with `createImageBitmap` is possible later and
  is not planned now.
- **15 treatments is a lot of CSS to get looking right.** Step 3 is the long one, and
  the look can only be judged in the story. The numbers in section 2 are a starting
  point.
- **System font stacks differ between machines.** The plate's type will look a little
  different on each. That is the price of loading no fonts.

## Open questions

1. **The name.** `Sleeve`, with layouts `Cover`, `Strip` and `Card`. Or `Artwork`, or
   `TrackTag`?
2. **The families.** Are these 14 the right ones? Electronic is split three ways
   (Electronic, Bass, Ambient) because the app is a DJ desk; other music is lumped more
   coarsely. Should House and Techno be apart?
3. **Reggae's red, gold and green.** Recognisable, and a cliché. Keep it, or use the
   sound-system speaker alone on a dark ground?
4. **The parser's home.** `@mleko/audio` is recommended. The alternative is a small
   publishable package of its own, with a mleko name, if people using the library
   outside this repository should get a reader too.
5. **A round variant.** The desk's decks are disc players. Should `Cover` have a disc
   cut, so the artwork can be the label on a deck's platter? It is cheap to add and is
   left out until asked for.
6. **A real-encoder fixture.** The tests write their own tags. Should one or two small
   silent MP3s tagged by real software be committed as well, to catch disagreements with
   the wild? They would carry made-up tags and made-up pictures.
7. **Other formats.** M4A and FLAC keep artwork differently. The slot accepts MP3 only
   today; is that staying so?
8. **Pressing the sleeve.** Display only is planned. Should a press do anything, such
   as show the artwork large?
9. **The showcase.** Made-up artwork only is planned. Should the story also take a
   dropped MP3 and show its real tags? That would make the showcase depend on the parser.
