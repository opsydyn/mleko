import { analyseTrack } from "./track-analysis";
import { decodeInWorker } from "./audio-workers";
import { mountDj } from "./dj-session";
import { sharedInput } from "./line-share";
import { mountRack } from "./rack-session";
import { Command, Renderer, Subscription, UiSchema } from "effect/ui";
import { BrowserHost, Html, HtmlSubscription } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import {
  Deferred,
  Effect,
  Exit,
  Option,
  Pull,
  Fiber,
  FiberHandle,
  Match,
  Redacted,
  Schema,
  Scope,
  ScopedRef,
  Stream,
} from "effect";
import {
  VisualScene,
  firstLightInput,
  importMilk,
  builtIn,
  waveStyle,
  maxMilkBytes,
  type MilkPreset,
  type Perturbation,
} from "@mleko/visuals";
import { GpuTarget, makeHost } from "@mleko/ui-webgpu";
import { openGraphSession } from "@mleko/webgpu";
import {
  beatSpanAt,
  type BeatSpan,
  arrivingFrames,
  decodes,
  openArrivingTrack,
  openTrack,
  openingBytes,
  roomFor,
  sourceFormat,
  streamable,
  openDjMixer,
  type DjMixer,
  TrackFailure,
  type Track,
  type TrackTags,
  lowBand,
  openLineIn,
  type LineIn,
  type LineInFailure,
} from "@mleko/audio";
import { outputRates } from "./output-device";
import { noPath, type PathOf, signalPath, waitingOn } from "./signal-path";
import {
  LoadTrack,
  MoveTransport,
  TrackPlace,
  TrackReports,
  trackControlsLayer,
  type transportActions,
} from "./track-controls";
import {
  BrowseAlbums,
  BrowseArtists,
  ClearKept,
  ConnectLibrary,
  CountKept,
  QueueTracks,
  ReadAhead,
  ResizeKept,
  OpenAlbum,
  FetchCover,
  FetchSong,
  LibraryAlbum,
  LibraryArtist,
  LibraryFacets,
  LibraryRow,
  SearchLibrary,
  libraryLayer,
} from "./library";
import { keptSizes } from "./kept-tracks";
import { browserChoices, KeepChoice, RecallChoice } from "./choices";
import { repairedCopy, type RepairOffer } from "./preset-repair";
import presetUrl from "../../../verification/fixtures/first-light.milk?url&no-inline";
import traceUrl from "../../../verification/reference/signals.f32?url";
import platterUrl from "../../../packages/audio/src/platter-processor.ts?worker&url";
import {
  Badge,
  beatLit,
  Cabinet,
  Entry,
  envelope,
  Fader,
  Feet,
  Grille,
  Handle,
  holdOver,
  holdPeak,
  JogWheel,
  Jack,
  kitNames,
  kits,
  Knob,
  Lcd,
  Legend,
  Meter,
  MeterScale,
  meterFall,
  notOver,
  levelFigures,
  Panel,
  Picker,
  Pilot,
  PushButton,
  Sleeve,
  SleeveStatus,
  Slot,
  ProgramMemory,
  surface,
  Ticker,
  Toggle,
  TrackTable,
  AlbumGrid,
  albumFacts,
  ArtistList,
  variousArtists,
  type AlbumTile,
  sortedBy,
  sortedTracks,
  trackColumns,
  trackTime,
  type TrackRow,
  type TrackSort,
  Valve,
  Waveform,
  type Colourway,
  type Finish,
  type Over,
  type Peak,
} from "@opsydyn/effect-knobs";
import { demoTags } from "./dj-demo";
import { brandName, skins, type Skin } from "./brand/brand";
import { casedFor, dressedFor } from "./brand/dress";
import { houseFile, takesHousePreset, type PresetOrigin } from "./brand/house-preset";
import { PresetLoadSchema, presetLoads, presetStatus } from "./preset-load";
import { programFile, programIndex, programNames } from "./programs";
import {
  deckGrid,
  ShownTagsSchema,
  showTags,
  tagsOf,
  sleeveStatus,
  TrackLoad,
  TrackLoadSchema,
  trackStatus,
  trackTitle,
  type LoadStage,
  type ShownTags,
} from "./track-load";
import { reached } from "./milestones";
import { albumSorts, joined, type Arriving } from "./music-source";

/** A track on its way onto a deck: a file that was picked, or audio arriving from a library. */
type Take = File | Arriving;
/** One run of a streamed track's samples. */
type Piece = { readonly left: Float32Array; readonly right: Float32Array };
const isPicked = (take: Take): take is File => take instanceof File;

/**
 * Marks the deck's count of starved blocks each time it grows, for as long as the track's
 * scope lasts (docs/adr/0032-listening-like-a-streaming-service.md).
 */
const underrunsMarked = (track: Track, side: string) =>
  track.reports.pipe(
    Stream.map((report) => report.underruns),
    Stream.filter((count) => count > 0),
    Stream.changes,
    Stream.runForEach((count) => reached("underran", { count, side })),
    Effect.forkScoped,
  );
/** How long the whole file is, in bytes. */
const sizeOf = (take: Take) => (isPicked(take) ? take.size : Option.getOrElse(take.total, () => 0));
// What can be typed into the library panel.
const libraryFields = ["Address", "Username", "Password", "Query"] as const;
/** Where a page of a search starts: what its source goes on from, and how many tracks come before. */
const PageStart = Schema.Struct({ from: Schema.String, before: Schema.Number });
// The library's albums and artists before a library that lists them has answered.
const unshelved = {
  shelved: false,
  view: "Tracks" as const,
  albums: [],
  albumShelf: { next: null, trail: [], total: null, sought: "" },
  albumPicked: "",
  artists: [],
  artistShelf: { next: null, trail: [], total: null, sought: "" },
  artistPicked: "",
  opened: null,
  byArtist: null,
};
// What a library that arranges itself can be filtered by, and the one chosen of each,
// or "" for all of them.
const filterFields = ["Genre", "Year", "Format"] as const;
const Filters = Schema.Struct({
  genre: Schema.String,
  year: Schema.String,
  format: Schema.String,
});
const noFilters = { genre: "", year: "", format: "" };
const noFacets = { genres: [], years: [], formats: [] };
type PageStart = typeof PageStart.Type;
// What the library's screen lists: its tracks, its albums or its artists
// (docs/adr/0029-albums-and-artists.md). Only a library that lists its albums has the last two.
const views = ["Tracks", "Albums", "Artists"] as const;
type View = (typeof views)[number];
/** An album or an artist as the screen holds the one it shows: the library's id, and its name. */
const Named = Schema.Struct({ id: Schema.String, name: Schema.String });
/** Where a list of albums or artists stands among its pages, and the words it was asked for by. */
const Shelf = Schema.Struct({
  next: Schema.NullOr(Schema.String),
  trail: Schema.Array(PageStart),
  total: Schema.NullOr(Schema.Number),
  sought: Schema.String,
});
const firstShelf = { next: null, trail: [], total: null, sought: "" };
const albumOrderTitles = { name: "Name", artist: "Artist", year: "Year" } as const;
// What of it is kept between visits, and under which keys. The password never is.
const rememberedFields = ["Address", "Username"] as const;
const keptUnder = {
  Address: "widmo/library/address",
  Username: "widmo/library/username",
} as const satisfies Record<(typeof rememberedFields)[number], string>;
const recallInto = (
  field: (typeof rememberedFields)[number],
  model: { readonly address: string; readonly username: string },
) => (field === "Address" ? model.address : model.username);
const Action = UiSchema.TaggedEnum({
  Frame: { delta: Schema.Number },
  TrackEnded: { generation: Schema.Number },
  // The track queued after the playing one took the deck on its last sample (slice 3c),
  // as the deck said at `at`, its context's time.
  TrackTurned: { generation: Schema.Number, at: Schema.Number },
  // On through the list a track was picked from, or back (ADR 0032, slice 3): the keys,
  // and where the needle is when PREV is pressed.
  Next: {},
  Previous: {},
  PlaceKnown: { seconds: Schema.Number },
  Pause: {},
  Resume: {},
  Step: {},
  Reset: {},
  Close: {},
  Audio: { files: Schema.Array(Schema.instanceOf(File)) },
  Preset: { files: Schema.Array(Schema.instanceOf(File)) },
  // Files dropped on the panel beside its slots, which the page takes as a preset.
  Dropped: { files: Schema.Array(Schema.instanceOf(File)) },
  Zoom: { value: Schema.Number },
  Level: { value: Schema.Number },
  Filter: { value: Schema.Number },
  // Seconds to move the playhead by, from the jog wheel.
  Scrub: { seconds: Schema.Number },
  // A hand on the jog wheel, or off it.
  Hold: { held: Schema.Boolean },
  // A place in the track, from 0 at its start to 1 at its end.
  Seek: { position: Schema.Number },
  // The line-in jack: the user wants the plug in, or wants it out.
  LineIn: { plugged: Schema.Boolean },
  // How the transport's own panel is dressed. Neither leaves this component.
  Dressed: { colourway: Schema.String },
  Finished: { finish: Schema.String },
  // The cabinet the transport sits in, or "None" for the bare panel.
  Kitted: { kit: Schema.String },
  Setup: {},
  SetupClosed: {},
  // The library panel: its key, what is typed into it, and what its server answers.
  Library: {},
  Typed: {
    field: Schema.Literals(libraryFields),
    value: Schema.String,
  },
  Connect: {},
  Connected: {
    server: Schema.String,
    arranges: Schema.Boolean,
    facets: LibraryFacets,
    shelved: Schema.Boolean,
  },
  Search: {},
  Found: {
    rows: Schema.Array(LibraryRow),
    next: Schema.NullOr(Schema.String),
    total: Schema.NullOr(Schema.Number),
    query: Schema.String,
    trail: Schema.Array(PageStart),
  },
  // A cover a found track named has an address to show it from, or null where it has none.
  Covered: { cover: Schema.String, address: Schema.NullOr(Schema.String) },
  // One of the library's filters was set, or cleared with "".
  Filtered: { field: Schema.Literals(filterFields), value: Schema.String },
  // The library's table: the login shown or put away, the column to order by, the line
  // picked, and a step to the page after or before.
  Source: {},
  Sorted: { column: Schema.Literals(trackColumns) },
  Selected: { id: Schema.String },
  Paged: { to: Schema.Literals(["Next", "Previous"]) },
  Chosen: { id: Schema.String },
  Fetched: { id: Schema.String },
  // What the Player keeps of the tracks it has played: counted, its size stepped, cleared.
  KeptCounted: { used: Schema.Number, size: Schema.Number, tracks: Schema.Number },
  KeptSized: {},
  KeptCleared: {},
  LibraryFailed: { reason: Schema.String },
  // The keys for what the screen lists, a page of albums or of artists, one picked or
  // opened, the order albums are listed in, and the key that goes back to where one was.
  Viewed: { view: Schema.Literals(views) },
  AlbumsFound: {
    albums: Schema.Array(LibraryAlbum),
    next: Schema.NullOr(Schema.String),
    total: Schema.NullOr(Schema.Number),
    query: Schema.String,
    trail: Schema.Array(PageStart),
  },
  ArtistsFound: {
    artists: Schema.Array(LibraryArtist),
    next: Schema.NullOr(Schema.String),
    total: Schema.NullOr(Schema.Number),
    query: Schema.String,
    trail: Schema.Array(PageStart),
  },
  AlbumPicked: { id: Schema.String },
  AlbumOpened: { id: Schema.String },
  ArtistPicked: { id: Schema.String },
  ArtistOpened: { id: Schema.String },
  AlbumsOrdered: { value: Schema.String },
  Back: {},
  // What was kept of the library's login on an earlier visit, or null if nothing was.
  Recalled: { field: Schema.Literals(rememberedFields), value: Schema.NullOr(Schema.String) },
  // The page's theme changed.
  Skinned: { skin: Schema.Literals(skins) },
});
// A preset's name as the Player prints it: its file name without the extension.
const presetTitle = (name: string) => name.replace(/\.milk$/i, "");
/**
 * A decoded opening without its last tenth of a second. Its final samples, a fraction of a
 * millisecond of them, differ from the whole track's, which carries on past where the
 * opening was cut; everything before them is the very same.
 */
const openingEdge = 4800;
const withoutEdge = (opening: AudioBuffer) => {
  const length = Math.max(1, opening.length - openingEdge);
  return {
    sampleRate: opening.sampleRate,
    length,
    duration: length / opening.sampleRate,
    numberOfChannels: opening.numberOfChannels,
    getChannelData: (channel: number) => opening.getChannelData(channel).subarray(0, length),
  };
};
// Printed beside the level fader: decibels below full, with none at all at the bottom.
const levelDecibels = levelFigures([0, 6, 12]);
const lineStates = ["Empty", "Asking", "Live"] as const;
type LineState = (typeof lineStates)[number];
// The jack's reading, as short as a panel would print it.
const lineText = (line: LineState) =>
  Match.value(line).pipe(
    Match.when("Empty", () => "Off"),
    Match.when("Asking", () => "Asking"),
    Match.when("Live", () => "Live"),
    Match.exhaustive,
  );
// What to tell someone whose input could not be opened.
const lineInRefusal = (failure: LineInFailure) =>
  Match.value(failure._tag).pipe(
    Match.when("Refused", () => "Line in refused · allow this page to use the microphone"),
    Match.when("NoInput", () => "Line in found no audio input"),
    Match.when("Unreadable", () => "Line in could not be opened · " + failure.message),
    Match.exhaustive,
  );
const colourways = [
  "Graphite",
  "Cream",
  "Teal",
  "Signal",
  "Ash",
  "Silver",
] as const satisfies ReadonlyArray<Colourway>;
const finishes = ["Brushed", "Satin", "Matte"] as const satisfies ReadonlyArray<Finish>;
// The cabinets the transport can be put in. "None" leaves the bare panel.
const cases = ["None", ...kitNames] as const;
const caseTitles: Readonly<Record<(typeof cases)[number], string>> = {
  None: "No case",
  Stack: "Stack",
  RhythmBox: "Rhythm box",
  FlightCase: "Flight case",
  MonoSynth: "Mono synth",
  TapeEcho: "Tape echo",
  HiFi: "Hi-fi",
};
const setupPanel = "player-setup-panel";
const libraryPanel = "player-library-panel";
// Whether a place in the viewport is on the setup's keys or an open panel of theirs. A
// press heard on the document says where it was and not what it was on.
const onSetup = (x: number, y: number) =>
  document.elementFromPoint(x, y)?.closest(".player-setup") != null;
// Which of the library panel's fields takes what was typed.
const typedInto = (field: (typeof libraryFields)[number], value: string) =>
  Match.value(field).pipe(
    Match.when("Address", () => ({ address: value })),
    Match.when("Username", () => ({ username: value })),
    Match.when("Password", () => ({ password: value })),
    Match.when("Query", () => ({ query: value })),
    Match.exhaustive,
  );
/**
 * A search of the library, and what the Player is told when it answers or fails. `trail`
 * is the pages gone through to the one asked for, which starts where the last of them
 * says; with none it is the first page. A search made as its words are typed is `settle`d.
 */
const startOf = (trail: ReadonlyArray<PageStart>) =>
  Option.match(Option.fromUndefinedOr(trail.at(-1)), {
    onNone: () => ({}),
    onSome: ({ from }) => ({ from }),
  });
const searching = (
  by: Arranging,
  query: string,
  trail: ReadonlyArray<PageStart> = [],
  settle = false,
) => {
  const asked = { query, ...startOf(trail), ...(settle ? { settle } : {}), ...arrangedBy(by) };
  return SearchLibrary.make(asked).pipe(
    Command.match({
      onSuccess: ({ rows, next, total }) => Action.Found({ rows, next, total, query, trail }),
      onFailure: ({ reason }) => Action.LibraryFailed({ reason }),
    }),
  );
};
/** Asks for the address of a cover a found track named. A cover that cannot be had has none. */
const covering = (cover: string) =>
  FetchCover.make({ cover }).pipe(
    Command.match({
      onSuccess: (covered) => Action.Covered(covered),
      onFailure: () => Action.Covered({ cover, address: null }),
    }),
  );
/** A found track as a line of the table: with its picture, where its cover has an address yet. */
const lineOf =
  (covers: Readonly<Record<string, string>>) =>
  ({ cover, ...row }: typeof LibraryRow.Type): TrackRow => {
    const picture = cover === undefined ? undefined : covers[cover];
    return picture === undefined ? row : { ...row, picture };
  };
/** The found tracks in the order the table shows them, which is the order they play on in. */
const shownLines = (model: {
  readonly found: ReadonlyArray<typeof LibraryRow.Type>;
  readonly covers: Readonly<Record<string, string>>;
  readonly arranges: boolean;
  readonly opened: unknown;
  readonly sort: TrackSort | null;
}) => {
  const lines = model.found.map(lineOf(model.covers));
  // A library that arranges itself has already ordered what it sent. So has one that sent
  // an album, all of it, in its own order, until the table is ordered by a heading.
  return model.arranges && model.opened === null
    ? lines
    : sortedTracks(lines, model.sort ?? undefined);
};
/** A line as a sleeve shows it: its artwork, or a face drawn for its genre where it has none. */
const sleeveOf = (line: TrackRow) => ({
  name: line.title,
  title: line.title,
  ...(line.artist === undefined ? {} : { artist: line.artist }),
  ...(line.album === undefined ? {} : { album: line.album }),
  ...(line.genre === undefined ? {} : { genre: line.genre }),
  ...(line.year === undefined ? {} : { year: String(line.year) }),
  ...(line.picture === undefined ? {} : { picture: line.picture }),
});
/** How the Player has the library arranged: whether it arranges itself, and how it is asked to. */
type Arranging = {
  readonly arranges: boolean;
  readonly sort: TrackSort | null;
  readonly filters: typeof Filters.Type;
};
const lowered = {
  Title: "title",
  Artist: "artist",
  Album: "album",
  Genre: "genre",
  Year: "year",
  Format: "format",
  Time: "length",
} as const;
/**
 * The order and filters a search carries. A library that does not arrange itself is asked
 * for none: the table orders the page it holds, and there is nothing to filter by.
 */
const orderOf = (sort: TrackSort | null) =>
  sort === null ? {} : { order: { by: lowered[sort.column], descending: sort.descending } };
const arrangedBy = ({ arranges, sort, filters }: Arranging) =>
  !arranges
    ? {}
    : {
        ...orderOf(sort),
        ...(filters.genre === "" ? {} : { genre: filters.genre }),
        ...(filters.year === "" ? {} : { year: Number(filters.year) }),
        ...(filters.format === "" ? {} : { format: filters.format }),
      };
const filtering = (filters: typeof Filters.Type) =>
  filters.genre !== "" || filters.year !== "" || filters.format !== "";
const filteredBy = (field: (typeof filterFields)[number], value: string) =>
  Match.value(field).pipe(
    Match.when("Genre", () => ({ genre: value })),
    Match.when("Year", () => ({ year: value })),
    Match.when("Format", () => ({ format: value })),
    Match.exhaustive,
  );
/**
 * The pages gone through to the page a key asks for, or nothing where there is no such
 * page: the first has none before it, and the last none after.
 */
const pagesTo = (
  to: "Next" | "Previous",
  held: {
    readonly trail: ReadonlyArray<PageStart>;
    readonly next: string | null;
    readonly found: { readonly length: number };
  },
): ReadonlyArray<PageStart> | undefined => {
  const { trail, next, found } = held;
  const before = trail.at(-1)?.before ?? 0;
  const pages =
    to === "Previous"
      ? Option.liftPredicate(trail.slice(0, -1), () => trail.length > 0)
      : Option.map(Option.fromNullOr(next), (from) => [
          ...trail,
          { from, before: before + found.length },
        ]);
  return Option.getOrUndefined(pages);
};
/** What the screen holds of the library's albums and artists, besides how it arranges tracks. */
type Shelving = Arranging & {
  readonly view: View;
  readonly albumOrder: (typeof albumSorts)[number];
  // The album whose tracks are listed, or null for the whole library's.
  readonly opened: typeof Named.Type | null;
  // The artist whose albums are listed, or null for every album.
  readonly byArtist: typeof Named.Type | null;
};
/** A page of the library's albums, and what the Player is told when it answers or fails. */
const listingAlbums = (
  by: Shelving,
  query: string,
  trail: ReadonlyArray<PageStart> = [],
  settle = false,
) =>
  BrowseAlbums.make({
    query,
    ...startOf(trail),
    ...(settle ? { settle } : {}),
    order: { by: by.albumOrder, descending: false },
    ...(by.byArtist === null ? {} : { artist: by.byArtist.id }),
    ...(by.filters.genre === "" ? {} : { genre: by.filters.genre }),
    ...(by.filters.year === "" ? {} : { year: Number(by.filters.year) }),
  }).pipe(
    Command.match({
      onSuccess: ({ albums, next, total }) =>
        Action.AlbumsFound({ albums, next, total, query, trail }),
      onFailure: ({ reason }) => Action.LibraryFailed({ reason }),
    }),
  );
/** A page of the library's artists. */
const listingArtists = (query: string, trail: ReadonlyArray<PageStart> = [], settle = false) =>
  BrowseArtists.make({ query, ...startOf(trail), ...(settle ? { settle } : {}) }).pipe(
    Command.match({
      onSuccess: ({ artists, next, total }) =>
        Action.ArtistsFound({ artists, next, total, query, trail }),
      onFailure: ({ reason }) => Action.LibraryFailed({ reason }),
    }),
  );
/**
 * Every track of an album, in its own order. They come as a search's do, all on one page,
 * so their covers are asked for as a search's are.
 */
const opening = (id: string) =>
  OpenAlbum.make({ id }).pipe(
    Command.match({
      onSuccess: ({ rows }) =>
        Action.Found({ rows, next: null, total: null, query: "", trail: [] }),
      onFailure: ({ reason }) => Action.LibraryFailed({ reason }),
    }),
  );
/** What the screen shows: an album opened shows its tracks. */
const shownOf = (model: Pick<Shelving, "view" | "opened">): View =>
  model.view === "Albums" && model.opened !== null ? "Tracks" : model.view;
/** Asks again for what the screen shows, by the words given, from the page `trail` reaches. */
const relisting = (
  by: Shelving,
  query: string,
  trail: ReadonlyArray<PageStart> = [],
  settle = false,
) =>
  Match.value(shownOf(by)).pipe(
    Match.when("Albums", () => listingAlbums(by, query, trail, settle)),
    Match.when("Artists", () => listingArtists(query, trail, settle)),
    Match.when("Tracks", () =>
      by.opened === null ? searching(by, query, trail, settle) : opening(by.opened.id),
    ),
    Match.exhaustive,
  );
/** An album as a sleeve on the grid: with its picture, where its cover has an address yet. */
const tileOf =
  (covers: Readonly<Record<string, string>>) =>
  (album: typeof LibraryAlbum.Type): AlbumTile => {
    const picture = album.cover === undefined ? undefined : covers[album.cover];
    return {
      id: album.id,
      name: album.name,
      ...(album.artist === undefined ? {} : { artist: album.artist }),
      ...(album.year === undefined ? {} : { year: album.year }),
      tracks: album.tracks,
      seconds: album.seconds,
      ...(picture === undefined ? {} : { picture }),
    };
  };
/** The covers whose addresses are kept: those the list shown still names. */
const keptCovers = (covers: Readonly<Record<string, string>>, named: ReadonlySet<string>) =>
  Object.fromEntries(Object.entries(covers).filter(([cover]) => named.has(cover)));
/** What the library says of the page it shows, and of where that stands among the rest. */
const pageNote = (
  found: number,
  before: number,
  more: boolean,
  total: number | null,
  [one, many]: readonly [string, string] = ["track", "tracks"],
) =>
  before === 0 && !more
    ? `${found} ${found === 1 ? one : many}`
    : total !== null
      ? `${many} ${before + 1}–${before + found} of ${total}`
      : more
        ? // Such a library does not say how many tracks matched, only that more follow.
          `${many} ${before + 1}–${before + found} · more follow`
        : `${many} ${before + 1}–${before + found} of ${before + found}`;
// What the library says beside its search: how far it has got.
const libraryNote = (server: string, searched: boolean, page: string) =>
  server === ""
    ? "Not connected"
    : !searched
      ? `${server} · reading the library`
      : `${server} · ${page}`;
// What the list says when it holds nothing. Only a search for nothing that found nothing
// shows the library to be empty.
const emptyNote = (searched: boolean, sought: string, filtered: boolean) =>
  !searched
    ? "Connect to list tracks"
    : sought === "" && !filtered
      ? "The library is empty"
      : "No matches";
/** A filter's window: every value the library has for it, each with its tracks counted. */
const filterOf = (
  h: Html.H<Action>,
  field: (typeof filterFields)[number],
  value: string,
  facets: ReadonlyArray<{ readonly value: string; readonly tracks: number }>,
  shown: (value: string) => string = (said) => said,
) =>
  Picker(h, {
    key: field,
    props: {
      label: `${field} filter`,
      legend: field,
      value,
      options: [
        { value: "", text: "All" },
        ...facets.map((facet) => ({
          value: facet.value,
          text: `${shown(facet.value)} (${facet.tracks})`,
        })),
      ],
    },
    onEmit: { Picked: ({ value: picked }) => Action.Filtered({ field, value: picked }) },
  });
type Action = (typeof Action)["Type"];

/** Asks the library for a track, for the deck. */
const fetching = (id: string) =>
  FetchSong.make({ id }).pipe(
    Command.match({
      onSuccess: () => Action.Fetched({ id }),
      onFailure: ({ reason }) => Action.LibraryFailed({ reason }),
    }),
  );

/** The next track in the queue, as the deck's display names it. */
const nextOf = (model: {
  readonly queue: ReadonlyArray<typeof LibraryRow.Type>;
  readonly queueAt: number;
}) => {
  const next = model.queue[model.queueAt + 1];
  return next === undefined
    ? undefined
    : [next.title, next.artist].filter((part) => part !== undefined).join(" · ");
};

/** Reads the next track in the queue ahead, where there is one. */
const readingAhead = (model: {
  readonly queue: ReadonlyArray<typeof LibraryRow.Type>;
  readonly queueAt: number;
}) => {
  const next = model.queue[model.queueAt + 1];
  return next === undefined ? [] : [ReadAhead.make({ id: next.id }).pipe(Command.asNoop)];
};

/** How far into a track PREV goes back to the one before, and not to its start. */
const previousWithin = 3;

/** Asks how much of the tracks played is kept (docs/adr/0032-listening-like-a-streaming-service.md). */
const counting = CountKept.make().pipe(Command.map(Action.KeptCounted));

/** An amount of storage as the panel says it: megabytes under a gigabyte, gigabytes over. */
const amount = (bytes: number) =>
  bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${Number((bytes / 1e9).toFixed(1))} GB`;
/** What the library's screen shows of the Player. */
type LibraryShown = {
  readonly library: boolean;
  readonly address: string;
  readonly username: string;
  readonly password: string;
  readonly query: string;
  readonly server: string;
  readonly found: ReadonlyArray<typeof LibraryRow.Type>;
  readonly covers: Readonly<Record<string, string>>;
  readonly searched: boolean;
  readonly sought: string;
  readonly asked: string;
  readonly next: string | null;
  readonly trail: ReadonlyArray<PageStart>;
  readonly sort: TrackSort | null;
  readonly selected: string;
  readonly login: boolean;
  readonly refused: string;
  readonly arranges: boolean;
  readonly facets: typeof LibraryFacets.Type;
  readonly filters: typeof Filters.Type;
  readonly total: number | null;
  readonly shelved: boolean;
  readonly view: View;
  readonly albums: ReadonlyArray<typeof LibraryAlbum.Type>;
  readonly albumShelf: typeof Shelf.Type;
  readonly albumPicked: string;
  readonly albumOrder: (typeof albumSorts)[number];
  readonly artists: ReadonlyArray<typeof LibraryArtist.Type>;
  readonly artistShelf: typeof Shelf.Type;
  readonly artistPicked: string;
  readonly opened: typeof Named.Type | null;
  readonly byArtist: typeof Named.Type | null;
  readonly kept: { readonly used: number; readonly size: number; readonly tracks: number };
};
/** The list shown, as its pages stand. */
const heldOf = (model: LibraryShown) =>
  Match.value(shownOf(model)).pipe(
    Match.when("Albums", () => ({ ...model.albumShelf, found: model.albums.length })),
    Match.when("Artists", () => ({ ...model.artistShelf, found: model.artists.length })),
    Match.when("Tracks", () => ({
      next: model.next,
      trail: model.trail,
      total: model.total,
      sought: model.sought,
      found: model.found.length,
    })),
    Match.exhaustive,
  );
const nouns = {
  Tracks: ["track", "tracks"],
  Albums: ["album", "albums"],
  Artists: ["artist", "artists"],
} as const satisfies Record<View, readonly [string, string]>;
/** One of the keys for what the screen lists. They interlock: the one down is the one lit. */
const viewKey = (h: Html.H<Action>, shown: View, view: View) =>
  h.span
    .class("player-browser-key")
    .key(view)
    .children(
      PushButton(h, {
        key: `view:${view}`,
        props: {
          label: `List the library's ${view.toLowerCase()}`,
          legend: view.toUpperCase(),
          shape: "Key",
          ring: "#8fe08a",
          lit: shown === view,
          on: shown === view,
        },
        onEmit: { Pressed: () => Action.Viewed({ view }), Released: () => undefined },
      }),
    );
/** Where in the library an album opened, or an artist's albums, stand. */
const crumbOf = (model: LibraryShown) =>
  [
    model.byArtist === null ? "Albums" : `Artists › ${model.byArtist.name}`,
    ...(model.opened === null ? [] : [model.opened.name]),
  ].join(" › ");
/** What a list of albums or artists says when it holds nothing. */
const shelfEmpty = (sought: string, filtered: boolean, noun: string) =>
  sought === "" && !filtered ? `The library has no ${noun}` : "No matches";
/** An album as a sleeve shows it: its cover, where it has an address yet, or its face. */
const albumTags = (covers: Readonly<Record<string, string>>, album: typeof LibraryAlbum.Type) => {
  const picture = album.cover === undefined ? undefined : covers[album.cover];
  return {
    name: album.name,
    title: album.name,
    album: album.name,
    ...(album.artist === undefined ? {} : { artist: album.artist }),
    ...(album.year === undefined ? {} : { year: String(album.year) }),
    ...(picture === undefined ? {} : { picture }),
  };
};
/** The library's albums as sleeves, and beside them what is known of the one picked. */
const albumParts = (h: Html.H<Action>, model: LibraryShown) => {
  const picked = Option.fromUndefinedOr(
    model.albums.find((album) => album.id === model.albumPicked),
  );
  const open = () =>
    Option.match(picked, {
      onNone: () => undefined,
      onSome: (album) => Action.AlbumOpened({ id: album.id }),
    });
  return [
    AlbumGrid(h, {
      key: "albums",
      props: {
        label: "Albums",
        albums: model.albums.map(tileOf(model.covers)),
        empty: shelfEmpty(
          model.albumShelf.sought,
          model.filters.genre !== "" || model.filters.year !== "" || model.byArtist !== null,
          "albums",
        ),
        selected: model.albumPicked,
      },
      onEmit: {
        Selected: ({ id }) => Action.AlbumPicked({ id }),
        Chosen: ({ id }) => Action.AlbumOpened({ id }),
      },
    }),
    h.div
      .class("player-browser-picked")
      .key("picked-album")
      .attrs({ role: "group", "aria-label": "Picked album" })
      .children(
        h.div
          .class("player-browser-facts")
          .key("facts")
          .children(
            Option.match(picked, {
              onNone: () => [
                h.p
                  .class("player-library-note")
                  .key("none")
                  .children("Pick an album to see what is known of it"),
              ],
              onSome: (album) => [
                h.div
                  .class("player-browser-head")
                  .key("head")
                  .children(
                    h.div.class("player-browser-art").children(
                      Sleeve(h, {
                        key: `album:${album.id}`,
                        props: {
                          label: "Picked album's artwork",
                          layout: "Cover",
                          status: SleeveStatus.Tagged({ tags: albumTags(model.covers, album) }),
                        },
                        onEmit: () => undefined,
                      }),
                    ),
                    h.div
                      .class("player-browser-title")
                      .attr("title", album.name)
                      .children(album.name),
                  ),
                known(h, "Artist", album.artist ?? variousArtists),
                known(h, "Holds", albumFacts(album)),
              ],
            }),
          ),
        h.span
          .class("player-browser-load")
          .key("open")
          .children(
            PushButton(h, {
              key: "open-album",
              props: {
                label: "Open the picked album",
                legend: "OPEN",
                shape: "Key",
                ring: "#8fe08a",
                lit: false,
                disabled: Option.isNone(picked),
                hint: "Or press an album twice, or Enter on it",
              },
              onEmit: { Pressed: open, Released: () => undefined },
            }),
          ),
      ),
  ];
};
/** The library's artists as a list, and beside it what is known of the one picked. */
const artistParts = (h: Html.H<Action>, model: LibraryShown) => {
  const picked = Option.fromUndefinedOr(
    model.artists.find((artist) => artist.id === model.artistPicked),
  );
  const open = () =>
    Option.match(picked, {
      onNone: () => undefined,
      onSome: ({ id }) => Action.ArtistOpened({ id }),
    });
  return [
    ArtistList(h, {
      key: "artists",
      props: {
        label: "Artists",
        artists: model.artists,
        empty: shelfEmpty(model.artistShelf.sought, false, "artists"),
        selected: model.artistPicked,
      },
      onEmit: {
        Selected: ({ id }) => Action.ArtistPicked({ id }),
        Chosen: ({ id }) => Action.ArtistOpened({ id }),
      },
    }),
    h.div
      .class("player-browser-picked")
      .key("picked-artist")
      .attrs({ role: "group", "aria-label": "Picked artist" })
      .children(
        h.div
          .class("player-browser-facts")
          .key("facts")
          .children(
            Option.match(picked, {
              onNone: () => [
                h.p
                  .class("player-library-note")
                  .key("none")
                  .children("Pick an artist to see their albums"),
              ],
              onSome: (artist) => [
                h.div
                  .class("player-browser-title")
                  .key("name")
                  .attr("title", artist.name)
                  .children(artist.name),
                known(h, "Albums", String(artist.albums)),
                known(h, "Tracks", String(artist.tracks)),
              ],
            }),
          ),
        h.span
          .class("player-browser-load")
          .key("open")
          .children(
            PushButton(h, {
              key: "open-artist",
              props: {
                label: "List the picked artist's albums",
                legend: "OPEN",
                shape: "Key",
                ring: "#8fe08a",
                lit: false,
                disabled: Option.isNone(picked),
                hint: "Or press an artist twice, or Enter on them",
              },
              onEmit: { Pressed: open, Released: () => undefined },
            }),
          ),
      ),
  ];
};
// The line the table has picked, where the page shown still holds it.
const pickedIn = (model: Pick<LibraryShown, "found" | "selected">) =>
  Option.fromUndefinedOr(model.found.find((row) => row.id === model.selected));
// One thing known of the picked track: what it is, and what the track says.
const known = <M>(h: Html.H<M>, caption: string, value: string | undefined) =>
  value !== undefined &&
  h.div
    .class("player-browser-known")
    .key(caption)
    .children(Legend(h, caption, { size: "Small" }), h.span.attr("title", value).children(value));
// The library as the Player's browse screen: it stands over the picture, above the deck,
// which plays on under it. A search and what it found as a table, the track picked in it,
// and the pages before and after.
const libraryScreen = (h: Html.H<Action>, model: LibraryShown, playing: string) => {
  const connected = model.server !== "";
  const shown = shownOf(model);
  const held = heldOf(model);
  const before = held.trail.at(-1)?.before ?? 0;
  const paged = held.trail.length > 0 || held.next !== null;
  const picked = pickedIn(model);
  const nonePicked = Option.isNone(picked);
  // The key is lit while the picked track is the one asked for.
  const loading = !nonePicked && model.asked === model.selected;
  const load = () =>
    Option.match(picked, {
      onNone: () => undefined,
      onSome: ({ id }) => Action.Chosen({ id }),
    });
  return h.div
    .id(libraryPanel)
    .class("player-browser")
    .attrs({
      role: "group",
      "aria-label": "Music library",
      hidden: model.library ? undefined : "",
    })
    .children(
      h.div.class("player-browser-bar").children(
        Entry(h, {
          key: "search",
          props: {
            label: "Search the library",
            legend: "SEARCH",
            value: model.query,
            kind: "Search",
            placeholder: "Title, artist or album",
            // An album opened is listed whole, so there is nothing in it to search.
            disabled: !connected || model.opened !== null,
          },
          onEmit: {
            Changed: ({ value }) => Action.Typed({ field: "Query", value }),
            Submitted: () => Action.Search(),
          },
        }),
        h.p
          .class("player-library-note")
          .attrs({ role: "status" })
          .children(
            model.refused === ""
              ? libraryNote(
                  model.server,
                  model.searched,
                  pageNote(held.found, before, held.next !== null, held.total, nouns[shown]) +
                    // Where the library does not order itself, the table orders the page it
                    // holds, and no more of the library than that.
                    (paged && model.sort !== null && !model.arranges
                      ? " · ordered within this page"
                      : ""),
                )
              : model.refused,
          ),
        h.span
          .class("player-browser-views")
          .attrs({ role: "group", "aria-label": "What the library lists" })
          .children(model.shelved && views.map((view) => viewKey(h, model.view, view))),
        h.span.class("player-browser-key").children(
          PushButton(h, {
            key: "source",
            props: {
              label: "Library login",
              legend: "SOURCE",
              shape: "Key",
              ring: "#8fe08a",
              lit: connected,
              on: !connected || model.login,
              hint: "Where the library is, and who is asking",
            },
            onEmit: { Pressed: () => Action.Source(), Released: () => undefined },
          }),
        ),
        h.span.class("player-browser-key").children(
          PushButton(h, {
            key: "shut",
            props: {
              label: "Close the library",
              legend: "CLOSE",
              shape: "Key",
              ring: "#f4cc56",
              lit: false,
            },
            onEmit: { Pressed: () => Action.Library(), Released: () => undefined },
          }),
        ),
      ),
      // What is kept of the tracks played, so that one heard again needs no network: how
      // much, the key that steps how much may be kept, and the key that lets it all go.
      h.div
        .class("player-browser-kept")
        .attrs({ role: "group", "aria-label": "Kept tracks" })
        .children(
          // Said as it changes, but not the panel's status, which says what the library is.
          h.p
            .class("player-library-note")
            .attrs({ "aria-live": "polite" })
            .children(
              model.kept.tracks === 0
                ? `Kept: none yet, up to ${amount(model.kept.size)}`
                : `Kept: ${model.kept.tracks} track${model.kept.tracks === 1 ? "" : "s"}, ` +
                    `${amount(model.kept.used)} of ${amount(model.kept.size)}`,
            ),
          h.span.class("player-browser-key").children(
            PushButton(h, {
              key: "kept-size",
              props: {
                label: "How much to keep",
                legend: "SIZE",
                shape: "Key",
                ring: "#8fe08a",
                lit: false,
                hint: "How much of the tracks played is kept, to play again with no network",
              },
              onEmit: { Pressed: () => Action.KeptSized(), Released: () => undefined },
            }),
          ),
          h.span.class("player-browser-key").children(
            PushButton(h, {
              key: "kept-clear",
              props: {
                label: "Clear the kept tracks",
                legend: "CLEAR",
                shape: "Key",
                ring: "#f4cc56",
                lit: false,
              },
              onEmit: { Pressed: () => Action.KeptCleared(), Released: () => undefined },
            }),
          ),
        ),
      // A library that arranges itself can be cut down to one genre, year or kind of file.
      model.arranges &&
        model.view === "Tracks" &&
        h.div
          .class("player-browser-filters")
          .key("filters")
          .attrs({ role: "group", "aria-label": "Filters" })
          .children(
            filterOf(h, "Genre", model.filters.genre, model.facets.genres),
            filterOf(h, "Year", model.filters.year, model.facets.years),
            filterOf(h, "Format", model.filters.format, model.facets.formats, (kind) =>
              kind.toUpperCase(),
            ),
          ),
      // Albums are listed in an order, and can be cut down to one genre or year.
      shown === "Albums" &&
        h.div
          .class("player-browser-filters")
          .key("album-filters")
          .attrs({ role: "group", "aria-label": "Filters" })
          .children(
            Picker(h, {
              key: "Order",
              props: {
                label: "Album order",
                legend: "Order",
                value: model.albumOrder,
                options: albumSorts.map((by) => ({ value: by, text: albumOrderTitles[by] })),
              },
              onEmit: { Picked: ({ value }) => Action.AlbumsOrdered({ value }) },
            }),
            filterOf(h, "Genre", model.filters.genre, model.facets.genres),
            filterOf(h, "Year", model.filters.year, model.facets.years),
          ),
      // Where an album opened, or an artist's albums, stand, and the key back to where one was.
      model.view === "Albums" &&
        (model.opened !== null || model.byArtist !== null) &&
        h.div
          .class("player-browser-crumbs")
          .key("crumbs")
          .attrs({ role: "navigation", "aria-label": "Where in the library" })
          .children(
            h.p.class("player-browser-crumb").children(crumbOf(model)),
            h.span.class("player-browser-key").children(
              PushButton(h, {
                key: "back",
                props: {
                  label: "Back to where the library was",
                  legend: "BACK",
                  shape: "Key",
                  ring: "#8fe08a",
                  lit: false,
                },
                onEmit: { Pressed: () => Action.Back(), Released: () => undefined },
              }),
            ),
          ),
      // The login stands open until a library answers, and behind its key after.
      (!connected || model.login) &&
        h.div
          .class("player-library-login")
          .key("login")
          .children(
            Entry(h, {
              key: "address",
              props: {
                label: "Library address",
                legend: "ADDRESS",
                value: model.address,
                kind: "Address",
                placeholder: "http://127.0.0.1:4533",
              },
              onEmit: {
                Changed: ({ value }) => Action.Typed({ field: "Address", value }),
                Submitted: () => Action.Connect(),
              },
            }),
            Entry(h, {
              key: "username",
              props: { label: "Library username", legend: "USER", value: model.username },
              onEmit: {
                Changed: ({ value }) => Action.Typed({ field: "Username", value }),
                Submitted: () => Action.Connect(),
              },
            }),
            Entry(h, {
              key: "password",
              props: {
                label: "Library password or key",
                legend: "PASSWORD / KEY",
                value: model.password,
                kind: "Secret",
              },
              onEmit: {
                Changed: ({ value }) => Action.Typed({ field: "Password", value }),
                Submitted: () => Action.Connect(),
              },
            }),
            h.span.class("player-library-connect").children(
              PushButton(h, {
                key: "connect",
                props: {
                  label: "Connect to the library",
                  legend: "CONNECT",
                  shape: "Key",
                  ring: "#8fe08a",
                  lit: connected,
                },
                onEmit: { Pressed: () => Action.Connect(), Released: () => undefined },
              }),
            ),
          ),
      h.div
        .class("player-browser-body")
        .key("body")
        .children(
          ...(shown === "Albums"
            ? albumParts(h, model)
            : shown === "Artists"
              ? artistParts(h, model)
              : [
                  TrackTable(h, {
                    key: "tracks",
                    props: {
                      label: "Tracks",
                      rows: shownLines(model),
                      // Every line has artwork: its cover, or its genre's face where it has none.
                      pictured: true,
                      empty: emptyNote(model.searched, model.sought, filtering(model.filters)),
                      ...(model.sort === null ? {} : { sort: model.sort }),
                      selected: model.selected,
                      current: model.asked,
                      disabled: !connected,
                    },
                    onEmit: {
                      Sorted: ({ column }) => Action.Sorted({ column }),
                      Selected: ({ id }) => Action.Selected({ id }),
                      Chosen: ({ id }) => Action.Chosen({ id }),
                    },
                  }),
                  h.div
                    .class("player-browser-picked")
                    .attrs({ role: "group", "aria-label": "Picked track" })
                    .children(
                      // What is known of it goes by under the key that loads it, which stays put.
                      h.div
                        .class("player-browser-facts")
                        .key("facts")
                        .children(
                          Option.match(picked, {
                            onNone: () => [
                              h.p
                                .class("player-library-note")
                                .key("none")
                                .children(
                                  connected ? "Pick a track to see what is known of it" : "",
                                ),
                            ],
                            onSome: (row) => [
                              h.div
                                .class("player-browser-head")
                                .key("head")
                                .children(
                                  h.div.class("player-browser-art").children(
                                    Sleeve(h, {
                                      // A sleeve remembers what became of its picture, so each track has its own.
                                      key: `art:${row.id}`,
                                      props: {
                                        label: "Picked track's artwork",
                                        layout: "Cover",
                                        status: SleeveStatus.Tagged({
                                          tags: sleeveOf(lineOf(model.covers)(row)),
                                        }),
                                      },
                                      onEmit: () => undefined,
                                    }),
                                  ),
                                  h.div
                                    .class("player-browser-title")
                                    .attr("title", row.title)
                                    .children(row.title),
                                ),
                              known(h, "Artist", row.artist),
                              known(h, "Album", row.album),
                              known(h, "Genre", row.genre),
                              known(
                                h,
                                "Year",
                                row.year === undefined ? undefined : String(row.year),
                              ),
                              known(h, "Format", row.format?.toUpperCase()),
                              known(
                                h,
                                "Time",
                                row.seconds === undefined ? undefined : trackTime(row.seconds),
                              ),
                            ],
                          }),
                        ),
                      h.span
                        .class("player-browser-load")
                        .key("load")
                        .children(
                          PushButton(h, {
                            key: "load",
                            props: {
                              label: "Load the picked track",
                              legend: "LOAD",
                              shape: "Key",
                              ring: "#8fe08a",
                              lit: loading,
                              disabled: nonePicked,
                              hint: "Or press a line twice, or Enter on it",
                            },
                            onEmit: {
                              Pressed: load,
                              Released: () => undefined,
                            },
                          }),
                        ),
                    ),
                ]),
        ),
      h.div
        .class("player-browser-foot")
        .key("foot")
        .children(
          // The line that says what is playing is put away under the screen, so it is said here.
          h.p
            .class("player-browser-playing")
            .attr("title", playing)
            .children(playing === "" ? "No track loaded" : `▶ ${playing}`),
          Legend(h, "Page", { size: "Small" }),
          h.span.class("player-browser-key").children(
            PushButton(h, {
              key: "previous",
              props: {
                label: "Previous page",
                legend: "PREV",
                shape: "Key",
                ring: "#8fe08a",
                lit: false,
                disabled: held.trail.length === 0,
              },
              onEmit: {
                Pressed: () => Action.Paged({ to: "Previous" }),
                Released: () => undefined,
              },
            }),
          ),
          h.span.class("player-browser-key").children(
            PushButton(h, {
              key: "next",
              props: {
                label: "Next page",
                legend: "NEXT",
                shape: "Key",
                ring: "#8fe08a",
                lit: false,
                disabled: held.next === null,
              },
              onEmit: { Pressed: () => Action.Paged({ to: "Next" }), Released: () => undefined },
            }),
          ),
        ),
    );
};
// One line of the setup panel: what is chosen, and a switch with a position for each choice.
const dress = <M>(
  h: Html.H<M>,
  caption: string,
  label: string,
  options: ReadonlyArray<string>,
  value: string,
  chosen: (value: string) => M,
) =>
  h.div
    .class("player-dress")
    .key(label)
    .children(
      Legend(h, caption),
      Toggle(h, {
        key: label,
        props: { label, options, value, orientation: "Horizontal" },
        onEmit: ({ value: picked }) => chosen(picked),
      }),
    );
// A narrow grille along the top of the case, so the picture above keeps its height.
const strip = Style.make({ minHeight: "44px", flex: "1", minWidth: "0" });
// The top of the case: a lamp keeping time, the grille, and the valves where a kit has them.
const top = Style.make({ display: "flex", alignItems: "center", gap: "14px" });
const lampWell = Style.make({ display: "grid", placeItems: "center", width: "30px" });
// The kits whose originals ran on valves.
const valved: ReadonlyArray<string> = ["Stack", "TapeEcho", "HiFi"];
// Room above for the handle and below for the feet, which stand outside the case.
const stood = Style.make({ marginTop: "22px", marginBottom: "10px" });
// The panel is kept slim, so the picture above it keeps its height.
const slim = Style.make({ padding: "10px 14px", borderRadius: "12px" });
// A reading under a dial, in the panel's own ink so it shows on any colourway.
const reading = Style.make({ color: surface.ink });
// How much of the track one turn of the jog wheel covers.
const secondsPerTurn = 1.8;
const filterText = (value: number) =>
  value === 0
    ? "Off"
    : // Short, as a panel would print it, so the reading fits under its dial.
      (value < 0 ? "LP " : "HP ") + Math.round(Math.abs(value) * 100) + "%";
// The transport's keys, left to right. Play is the one the eye should find.
const transportKeys = [
  // Each ring's colour is a page variable, so a theme can relight it.
  { action: "Previous", icon: "previous", ring: "var(--player-key, #8fa3ad)" },
  { action: "Reset", icon: "return", ring: "var(--player-key, #8fa3ad)" },
  { action: "Pause", icon: "pause", ring: "var(--player-pause, #f4cc56)" },
  { action: "Resume", icon: "play", ring: "var(--player-play, #8fe08a)" },
  { action: "Step", icon: "step", ring: "var(--player-key, #8fa3ad)" },
  { action: "Next", icon: "next", ring: "var(--player-key, #8fa3ad)" },
] as const;
type TransportKey = (typeof transportKeys)[number]["action"];
// With a track loaded the key plays it. With none it resumes the picture alone.
const keyLabel = (action: TransportKey, track: string) =>
  action === "Resume"
    ? track
      ? "Play"
      : "Resume"
    : action === "Next"
      ? "Next track"
      : action === "Previous"
        ? "Previous track"
        : action;
const keyLit = (action: TransportKey, playing: boolean) =>
  action === "Resume" ? playing : action === "Pause" ? !playing : false;
const keyPressed = (action: TransportKey) => Action[action]();
// What in the Player moves deck A's track, and so takes it from a running demo.
const playerTakes = new Set<(typeof Action.Type)["_tag"]>([
  "Preset",
  "LineIn",
  "Scrub",
  "Hold",
  "Seek",
]);
const Controls = Html.component({
  name: "Transport",
  message: Action,
  events: Action,
  model: Schema.Struct({
    zoom: Schema.Number,
    colourway: Schema.Literals(colourways),
    finish: Schema.Literals(finishes),
    kit: Schema.Literals(cases),
    // Whether the setup panel is open.
    setup: Schema.Boolean,
    // Whether the library panel is open, and what is typed into it. The password is held
    // only until it has been turned into a token.
    library: Schema.Boolean,
    address: Schema.String,
    username: Schema.String,
    password: Schema.String,
    query: Schema.String,
    // The server connected to, as it names itself, or "" before one is.
    server: Schema.String,
    // What the latest search found, whether there has been one, what it asked for, and the
    // track last asked for.
    found: Schema.Array(LibraryRow),
    // The address of each cover those tracks name, once it has been fetched.
    covers: Schema.Record(Schema.String, Schema.String),
    searched: Schema.Boolean,
    sought: Schema.String,
    asked: Schema.String,
    // Where the next page of that search starts, or null on the last, and the pages gone
    // through to reach the one shown.
    next: Schema.NullOr(Schema.String),
    trail: Schema.Array(PageStart),
    // The column the table is ordered by, or null for the order the library gave; the
    // line picked in it, or ""; and whether the login is shown over it once connected.
    sort: Schema.NullOr(
      Schema.Struct({ column: Schema.Literals(trackColumns), descending: Schema.Boolean }),
    ),
    selected: Schema.String,
    login: Schema.Boolean,
    // Whether the library orders and filters itself, what it can be filtered by, the
    // filters set, and how many tracks the latest search matched where the library says.
    arranges: Schema.Boolean,
    facets: LibraryFacets,
    filters: Filters,
    total: Schema.NullOr(Schema.Number),
    // Whether the library lists its albums and artists; which it shows; the latest page of
    // each, where it stands, and the one picked; the order albums are listed in; the album
    // opened, or null; and the artist whose albums are listed, or "".
    shelved: Schema.Boolean,
    view: Schema.Literals(views),
    albums: Schema.Array(LibraryAlbum),
    albumShelf: Shelf,
    albumPicked: Schema.String,
    albumOrder: Schema.Literals(albumSorts),
    artists: Schema.Array(LibraryArtist),
    artistShelf: Shelf,
    artistPicked: Schema.String,
    opened: Schema.NullOr(Named),
    byArtist: Schema.NullOr(Named),
    // Why the library last stopped, or "" while it has not.
    refused: Schema.String,
    // The list a track was picked from, played on through, and where in it the deck is.
    // Whether the track asked for plays once it is ready, as one played on to does.
    queue: Schema.Array(LibraryRow),
    queueAt: Schema.Number,
    playOn: Schema.Boolean,
    // When the deck last turned to a queued track: the same turn is not taken twice.
    turnedAt: Schema.Number,
    // Whether the listener's own move through the queue, a pick, NEXT or PREV, is still
    // loading. Until it is in, the deck's end or turn does not move the queue as well.
    moving: Schema.Boolean,
    // How much of the tracks played is kept, of how much may be, in how many tracks.
    kept: Schema.Struct({ used: Schema.Number, size: Schema.Number, tracks: Schema.Number }),
    // How the panel was dressed before the Mleko theme dressed it, to put back after.
    undressed: Schema.NullOr(
      Schema.Struct({ colourway: Schema.Literals(colourways), finish: Schema.Literals(finishes) }),
    ),
  }),
  // `time` and `bpm` are already formatted for the display.
  props: Schema.Struct({
    // Whether the music library is on offer: its key, its panel and its mention on the
    // empty display. It is, with `?library` in the address, and is not without.
    libraryOffered: Schema.Boolean,
    level: Schema.Number,
    filter: Schema.Number,
    track: Schema.String,
    // What the track's tags say of it, its picture as an address.
    tags: ShownTagsSchema,
    // How far deck A's latest track load has got.
    load: TrackLoadSchema,
    // What deck A's port shows of its latest preset load.
    presetLoad: PresetLoadSchema,
    // The preset the picture is drawn from, and whether the transport is running.
    preset: Schema.String,
    playing: Schema.Boolean,
    generation: Schema.Number,
    mixed: Schema.Boolean,
    djVisible: Schema.Boolean,
    time: Schema.String,
    bpm: Schema.String,
    // The track's way to the speakers, as annunciators under the time and the tempo.
    path: Schema.Struct({
      label: Schema.String,
      items: Schema.Array(Schema.Struct({ text: Schema.String, lit: Schema.Boolean })),
    }),
    // The loaded track's loudness, column by column, and how far through it playback is.
    low: Schema.Array(Schema.Number),
    high: Schema.Array(Schema.Number),
    // The track's beats along it, and which of them opens a bar.
    grid: Schema.Struct({
      beats: Schema.Array(Schema.Number),
      downbeat: Schema.optionalKey(Schema.Number),
    }),
    progress: Schema.Number,
    span: Schema.String,
    // What is being heard on each side, and the peak each has held, as amplitudes.
    left: Schema.Number,
    right: Schema.Number,
    leftPeak: Schema.Number,
    rightPeak: Schema.Number,
    // Whether each side's over lamp is lit: it has just played a sample at full scale.
    leftOver: Schema.Boolean,
    rightOver: Schema.Boolean,
    // The line-in jack: whether an input is connected, which, and how loud it is.
    line: Schema.Literals(lineStates),
    lineDevice: Schema.String,
    lineLevel: Schema.Number,
    // The low end of what is heard, and whether playback is on a beat.
    bass: Schema.Number,
    beat: Schema.Boolean,
  }),
}).make({
  init: ($) =>
    $.set({
      zoom: 1,
      colourway: "Graphite" as const,
      finish: "Brushed" as const,
      kit: "None" as const,
      setup: false,
      library: false,
      address: "",
      username: "",
      password: "",
      query: "",
      server: "",
      found: [],
      searched: false,
      sought: "",
      asked: "",
      next: null,
      trail: [],
      sort: null,
      selected: "",
      login: false,
      covers: {},
      arranges: false,
      facets: noFacets,
      filters: noFilters,
      total: null,
      ...unshelved,
      albumOrder: "name" as const,
      refused: "",
      queue: [],
      queueAt: -1,
      playOn: false,
      turnedAt: -1,
      moving: false,
      kept: { used: 0, size: keptSizes[1], tracks: 0 },
      undressed: null,
    }).run(
      counting,
      // Where the library was and who logged in to it, as last kept. Never the password.
      ...rememberedFields.map((field) =>
        RecallChoice.make({ key: keptUnder[field] }).pipe(
          Command.map((value) => Action.Recalled({ field, value })),
        ),
      ),
    ),
  update: ($, a) => {
    switch (a._tag) {
      case "Audio":
        // A file of the listener's own is played on its own: the queue is let go.
        return a.files[0]
          ? $.evolve({ queue: [], queueAt: -1, playOn: false }).run(
              LoadTrack.make({ file: a.files[0] }),
            )
          : $.model;
      case "Pause":
      case "Resume":
      case "Step":
      case "Reset":
        return $.run(MoveTransport.make({ action: a._tag }));
      case "Zoom":
        return $.evolve({ zoom: a.value }).emit(a);
      case "Dressed": {
        const colourway = colourways.find((name) => name === a.colourway);
        return colourway === undefined ? $.model : $.evolve({ colourway });
      }
      case "Finished": {
        const finish = finishes.find((name) => name === a.finish);
        return finish === undefined ? $.model : $.evolve({ finish });
      }
      case "Setup":
        return $.evolve({ setup: !$.model.setup, library: false });
      case "SetupClosed":
        return $.evolve({ setup: false, library: false });
      case "Library":
        // Opened, it counts what is kept: a track is kept once all of it has come.
        return $.model.library
          ? $.evolve({ library: false, setup: false })
          : $.evolve({ library: true, setup: false }).run(counting);
      case "Typed":
        // The search is made as its words are typed, from the first page.
        return a.field === "Query" && $.model.server !== ""
          ? $.evolve({ query: a.value, refused: "" }).run(relisting($.model, a.value, [], true))
          : $.evolve(typedInto(a.field, a.value));
      case "Connect": {
        const { address, username, password } = $.model;
        // One of Mleko's own servers knows a listener by their key alone, so no name is asked for here.
        if (address.trim() === "") return $.evolve({ refused: "Fill in the address" });
        return $.evolve({
          refused: "",
          server: "",
          found: [],
          covers: {},
          searched: false,
          next: null,
          trail: [],
          selected: "",
          arranges: false,
          facets: noFacets,
          filters: noFilters,
          total: null,
          ...unshelved,
        }).run(
          ConnectLibrary.make({ url: address, username, password: Redacted.make(password) }).pipe(
            Command.match({
              onSuccess: ({ name, arranges, facets, shelved }) =>
                Action.Connected({ server: name, arranges, facets, shelved }),
              onFailure: ({ reason }) => Action.LibraryFailed({ reason }),
            }),
          ),
        );
      }
      case "Connected":
        // What logged in is kept for the next visit: the server said it was right. The
        // library is listed at once, by whatever is in the search, which may be nothing.
        return $.evolve({
          server: a.server,
          arranges: a.arranges,
          facets: a.facets,
          shelved: a.shelved,
          password: "",
          refused: "",
          login: false,
          queue: [],
          queueAt: -1,
          playOn: false,
        }).run(
          searching({ ...$.model, arranges: a.arranges }, $.model.query),
          KeepChoice.make({ key: keptUnder.Address, value: $.model.address }).pipe(Command.asNoop),
          KeepChoice.make({ key: keptUnder.Username, value: $.model.username }).pipe(
            Command.asNoop,
          ),
        );
      case "Recalled":
        // What was kept fills an empty field, never one already typed into.
        return a.value === null || recallInto(a.field, $.model) !== ""
          ? $.model
          : $.evolve(typedInto(a.field, a.value));
      case "Search":
        // An empty search is a search too: it lists what the library has.
        if ($.model.server === "") return $.model;
        return $.evolve({ refused: "" }).run(relisting($.model, $.model.query));
      case "Found": {
        // An address is kept while the page still has a track of that cover, and each
        // cover that has none yet is asked for once.
        const named = new Set(
          a.rows.flatMap((row) => (row.cover === undefined ? [] : [row.cover])),
        );
        const covers = Object.fromEntries(
          Object.entries($.model.covers).filter(([cover]) => named.has(cover)),
        );
        return $.evolve({
          covers,
          found: a.rows,
          next: a.next,
          total: a.total,
          trail: a.trail,
          searched: true,
          sought: a.query,
          // A line stays picked while the page still holds it.
          selected: a.rows.some((row) => row.id === $.model.selected) ? $.model.selected : "",
        }).run(...[...named].filter((cover) => !(cover in covers)).map(covering));
      }
      case "Covered":
        // One that comes after its page has gone is for no track here, and is passed over.
        return a.address === null ||
          (!$.model.found.some((row) => row.cover === a.cover) &&
            !$.model.albums.some((album) => album.cover === a.cover))
          ? $.model
          : $.evolve({ covers: { ...$.model.covers, [a.cover]: a.address } });
      case "Source":
        return $.evolve({ login: !$.model.login });
      case "Sorted": {
        const sort = sortedBy($.model.sort ?? undefined, a.column);
        // A library that orders itself is asked again, from its first page in the new order.
        // An album opened is all on the page, which the table orders.
        return $.model.arranges && $.model.opened === null
          ? $.evolve({ sort, refused: "" }).run(searching({ ...$.model, sort }, $.model.query))
          : $.evolve({ sort });
      }
      case "Filtered": {
        const filters = { ...$.model.filters, ...filteredBy(a.field, a.value) };
        return $.evolve({ filters, refused: "" }).run(
          relisting({ ...$.model, filters }, $.model.query),
        );
      }
      case "Selected":
        return $.evolve({ selected: a.id });
      case "Paged": {
        const held = heldOf($.model);
        const pages = pagesTo(a.to, { ...held, found: { length: held.found } });
        return pages === undefined
          ? $.model
          : $.evolve({ refused: "" }).run(relisting($.model, held.sought, pages));
      }
      case "Viewed": {
        // A key pressed lists from the top what it is for, even the list already shown.
        const listed = { view: a.view, opened: null, byArtist: null };
        return $.evolve({ ...listed, refused: "" }).run(
          relisting({ ...$.model, ...listed }, $.model.query),
        );
      }
      case "AlbumsFound": {
        const named = new Set(
          a.albums.flatMap((album) => (album.cover === undefined ? [] : [album.cover])),
        );
        const covers = keptCovers($.model.covers, named);
        return $.evolve({
          covers,
          albums: a.albums,
          albumShelf: { next: a.next, total: a.total, trail: a.trail, sought: a.query },
          searched: true,
          albumPicked: a.albums.some((album) => album.id === $.model.albumPicked)
            ? $.model.albumPicked
            : "",
        }).run(...[...named].filter((cover) => !(cover in covers)).map(covering));
      }
      case "ArtistsFound":
        return $.evolve({
          artists: a.artists,
          artistShelf: { next: a.next, total: a.total, trail: a.trail, sought: a.query },
          searched: true,
          artistPicked: a.artists.some((artist) => artist.id === $.model.artistPicked)
            ? $.model.artistPicked
            : "",
        });
      case "AlbumPicked":
        return $.evolve({ albumPicked: a.id });
      case "ArtistPicked":
        return $.evolve({ artistPicked: a.id });
      case "AlbumOpened": {
        const album = $.model.albums.find((held) => held.id === a.id);
        if (album === undefined) return $.model;
        // An album opened lists all its tracks in its own order, whatever was sought.
        const opened = { id: album.id, name: album.name };
        return $.evolve({
          opened,
          sort: null,
          query: "",
          albumPicked: a.id,
          found: [],
          selected: "",
          trail: [],
          next: null,
          total: null,
          refused: "",
        }).run(opening(album.id));
      }
      case "ArtistOpened": {
        const artist = $.model.artists.find((held) => held.name === a.id);
        if (artist === undefined) return $.model;
        const listed = {
          view: "Albums" as const,
          byArtist: { id: artist.id, name: artist.name },
          opened: null,
        };
        return $.evolve({
          ...listed,
          query: "",
          artistPicked: a.id,
          albums: [],
          albumShelf: firstShelf,
          albumPicked: "",
          refused: "",
        }).run(listingAlbums({ ...$.model, ...listed }, ""));
      }
      case "Back": {
        // Back from an album is to the albums it was among, as they were left, with their
        // covers asked for again where its tracks let them go.
        if ($.model.opened !== null) {
          const { covers } = $.model;
          const missing = new Set(
            $.model.albums.flatMap((album) =>
              album.cover === undefined || album.cover in covers ? [] : [album.cover],
            ),
          );
          return $.evolve({ opened: null, query: $.model.albumShelf.sought, refused: "" }).run(
            ...[...missing].map(covering),
          );
        }
        // Back from an artist's albums is to the artists, as they were left.
        return $.model.byArtist === null
          ? $.model
          : $.evolve({
              view: "Artists",
              byArtist: null,
              query: $.model.artistShelf.sought,
              refused: "",
            });
      }
      case "AlbumsOrdered": {
        const albumOrder = albumSorts.find((by) => by === a.value);
        if (albumOrder === undefined) return $.model;
        return $.evolve({ albumOrder, refused: "" }).run(
          listingAlbums({ ...$.model, albumOrder }, $.model.query),
        );
      }
      case "Chosen": {
        // The list it is picked from becomes the queue, played on through from it.
        const queue = shownLines($.model).flatMap(
          (line) => $.model.found.find((row) => row.id === line.id) ?? [],
        );
        return $.evolve({
          asked: a.id,
          refused: "",
          queue,
          queueAt: queue.findIndex((row) => row.id === a.id),
          playOn: false,
          moving: true,
        })
          .emit(a)
          .run(
            QueueTracks.make({ ids: queue.map((row) => row.id) }).pipe(Command.asNoop),
            fetching(a.id),
          );
      }
      case "Fetched":
        // The track is kept as it comes: what is kept is counted again for the next look.
        // A track played on to plays as soon as it is ready.
        // And the next in the queue is read ahead, once this one has come (slice 3b).
        return $.model.playOn
          ? $.evolve({ playOn: false, moving: false }).run(
              counting,
              MoveTransport.make({ action: "Resume" }).pipe(Command.asNoop),
              ...readingAhead($.model),
            )
          : $.evolve({ moving: false }).run(counting, ...readingAhead($.model));
      case "TrackEnded": {
        // The deck's own end: on to the next in the queue, playing, or stopped at the last.
        // Where the listener has moved on already, their move stands: it is not moved again.
        const next = $.model.queue[$.model.queueAt + 1];
        return next === undefined || $.model.moving
          ? $.emit(a)
          : $.evolve({ queueAt: $.model.queueAt + 1, asked: next.id, playOn: true })
              .emit(a)
              .run(fetching(next.id));
      }
      case "TrackTurned": {
        // On the sample: the queue moves on with the deck, and the one after is read ahead.
        if (a.at === $.model.turnedAt || $.model.moving) return $.model;
        const queueAt = $.model.queueAt + 1;
        const now = $.model.queue[queueAt];
        return $.evolve({ turnedAt: a.at, queueAt, asked: now?.id ?? $.model.asked })
          .emit(a)
          .run(counting, ...readingAhead({ queue: $.model.queue, queueAt }));
      }
      case "Next": {
        const next = $.model.queue[$.model.queueAt + 1];
        return next === undefined
          ? $.model
          : $.evolve({
              queueAt: $.model.queueAt + 1,
              asked: next.id,
              playOn: $.props.playing,
              moving: true,
            })
              .emit(a)
              .run(fetching(next.id));
      }
      case "Previous":
        return $.run(
          TrackPlace.make().pipe(Command.map((seconds) => Action.PlaceKnown({ seconds }))),
        );
      case "PlaceKnown": {
        // Past its first seconds, back to the start of the track playing; within them, to
        // the track before it, as streaming services do.
        const before = $.model.queue[$.model.queueAt - 1];
        return before === undefined || a.seconds > previousWithin
          ? $.run(MoveTransport.make({ action: "Reset" }).pipe(Command.asNoop))
          : $.evolve({
              queueAt: $.model.queueAt - 1,
              asked: before.id,
              playOn: $.props.playing,
              moving: true,
            })
              .emit(a)
              .run(fetching(before.id));
      }
      case "KeptCounted":
        return $.evolve({ kept: { used: a.used, size: a.size, tracks: a.tracks } });
      case "KeptSized": {
        const at = keptSizes.findIndex((size) => size === $.model.kept.size);
        const size = keptSizes[(at + 1) % keptSizes.length] ?? keptSizes[1];
        return $.run(ResizeKept.make({ size }).pipe(Command.map(Action.KeptCounted)));
      }
      case "KeptCleared":
        return $.run(ClearKept.make().pipe(Command.map(Action.KeptCounted)));
      case "LibraryFailed":
        return $.evolve({ refused: a.reason, moving: false });
      case "Skinned":
        return $.set(dressedFor(a.skin, $.model));
      case "Kitted": {
        const kit = cases.find((name) => name === a.kit);
        if (kit === undefined) return $.model;
        // A case brings the panel that suits it, unless the theme is dressing the panel;
        // either way the panel can still be changed after.
        return kit === "None" ? $.evolve({ kit }) : $.set({ ...casedFor(kits[kit], $.model), kit });
      }
      default:
        return $.emit(a);
    }
  },
  subscriptions: ({ props, model }) => [
    // Escape puts the setup panel or the library away, from wherever the keyboard is.
    (model.setup || model.library) &&
      HtmlSubscription.onDocument("keydown", ({ key }) =>
        key === "Escape" ? Action.SetupClosed() : undefined,
      ),
    // So does a pointer's press anywhere outside the setup panel. The press is heard here
    // and not taken, so a control pressed with the panel open is pressed all the same. A
    // press from the keyboard has no place on the page, and Escape is the keyboard's way
    // out. The library is a screen, not a panel: it stays while the deck under it is played.
    model.setup &&
      HtmlSubscription.onDocument("click", ({ pointerType, x, y }) =>
        pointerType === "" || onSetup(x, y) ? undefined : Action.SetupClosed(),
      ),
    !props.djVisible &&
      (props.generation > 0 || props.mixed || props.line === "Live") &&
      HtmlSubscription.onAnimationFrame((delta) => Action.Frame({ delta })),
    props.generation > 0 &&
      Subscription.make("track ended", props.generation, (generation) =>
        Stream.unwrap(Effect.map(TrackReports, (current) => current())).pipe(
          Stream.filter((report) => report._tag === "Ended" || report._tag === "Turned"),
          Stream.tap((report) =>
            report._tag === "Ended" ? reached("ended", { generation }) : Effect.void,
          ),
          Stream.map((report) =>
            report._tag === "Ended"
              ? Action.TrackEnded({ generation })
              : Action.TrackTurned({ generation, at: report.contextTime }),
          ),
        ),
      ),
  ],
  view: (h, model) => {
    const panel = Panel(h, {
      label: "Transport",
      finish: model.finish,
      colourway: model.colourway,
    })
      .pipe(css(slim))
      .children(
        // The panel takes its own drops: a track or preset at its slots, and a preset
        // anywhere beside them, as the page would.
        h.div
          .class("player")
          .dropTarget({ accepts: ["Files"], dropEffect: "copy" })
          .on("drop", ({ files }) => Action.Dropped({ files }))
          .children(
            // The library's screen stands first, where the display is.
            h.props.libraryOffered &&
              libraryScreen(
                h,
                model,
                [trackTitle(h.props.track, h.props.tags), h.props.tags.artist]
                  .filter(Boolean)
                  .join(" · "),
              ),
            h.div.class("player-wave").children(
              // An empty display says what would fill it.
              !h.props.track &&
                h.div
                  .class("player-wave-hint")
                  .children(
                    Legend(
                      h,
                      h.props.libraryOffered
                        ? "Open an MP3, WAV or FLAC, pick one from Library, or press Demo"
                        : "Open an MP3, or press Demo to hear a mix",
                    ),
                  ),
              Waveform(h, {
                props: {
                  label: h.props.track ? "Track position" : "Track position, no track loaded",
                  valueText: h.props.span,
                  low: h.props.low,
                  high: h.props.high,
                  progress: h.props.progress,
                  grid: h.props.grid,
                },
                onEmit: ({ position }) => Action.Seek({ position }),
              }),
            ),
            h.div.class("player-deck").children(
              h.div.class("player-now").children(
                h.div.class("player-sleeve").children(
                  Sleeve(h, {
                    key: "sleeve",
                    props: {
                      label: "Track artwork",
                      layout: "Cover",
                      status: sleeveStatus(h.props.load, h.props.track, h.props.tags),
                    },
                    onEmit: () => undefined,
                  }),
                ),
                h.div
                  .class("player-title")
                  .attr("title", h.props.track)
                  .children(
                    Ticker(h, {
                      text: trackTitle(h.props.track, h.props.tags) || "No track loaded",
                    }),
                  ),
                // Under the title, who it is by. The preset and the time are on the displays
                // made for them, and are not said again here.
                h.div.class("player-sub").children(
                  h.props.tags.artist !== undefined && h.span(h.props.tags.artist),
                  // And what plays next, where the track was picked from a list.
                  nextOf(model) !== undefined &&
                    h.span.class("player-next").children(`Next: ${nextOf(model)}`),
                ),
                // Ten presets to hand, on the top line with what is playing.
                h.div.class("player-programs").children(
                  ProgramMemory(h, {
                    key: "programs",
                    props: {
                      label: "Programs",
                      names: programNames,
                      selected: programIndex(h.props.preset),
                      elsewhere: h.props.preset,
                      columns: 10,
                    },
                    onEmit: ({ index }) => Action.Preset({ files: programFile(index) }),
                  }),
                ),
              ),
              h.div.class("player-sources").children(
                h.span.class("player-disc").children(
                  Slot(h, {
                    key: "disc",
                    props: {
                      label: "MP3 audio",
                      legend: "LOAD TRACK",
                      media: "Disc",
                      accept: [".mp3", ".wav", ".flac", "audio/mpeg", "audio/wav", "audio/flac"],
                      status: trackStatus(h.props.load, h.props.track),
                      accent: "currentColor",
                    },
                    onEmit: ({ files }) => Action.Audio({ files }),
                  }),
                ),
                h.span.class("player-cart").children(
                  Slot(h, {
                    key: "cartridge",
                    props: {
                      label: "MilkDrop preset (choose or drop)",
                      legend: "LOAD PRESET",
                      media: "Cartridge",
                      accept: [".milk"],
                      status: presetStatus(h.props.preset, h.props.presetLoad, presetTitle),
                      accent: "currentColor",
                    },
                    onEmit: ({ files }) => Action.Preset({ files }),
                  }),
                ),
                h.a
                  .class("player-link")
                  .attr("href", presetUrl)
                  .attr("download", "first-light.milk")
                  .children("Example .milk"),
              ),
              h.div
                .class("player-keys")
                .attr("role", "group")
                .attr("aria-label", "Playback")
                .children(
                  transportKeys.map((key) =>
                    h.div
                      .key(key.action)
                      .class("player-key")
                      .attr("data-key", key.action)
                      .children(
                        PushButton(h, {
                          key: key.action,
                          props: {
                            label: keyLabel(key.action, h.props.track),
                            legend: key.action,
                            icon: key.icon,
                            ring: key.ring,
                            lit: keyLit(key.action, h.props.playing),
                          },
                          onEmit: {
                            Pressed: () => keyPressed(key.action),
                            Released: () => undefined,
                          },
                        }),
                      ),
                  ),
                ),
              h.div.class("player-rack").children(
                h.div.class("player-display").children(
                  Lcd(h, {
                    label: h.props.track || "No track loaded",
                    readouts: [
                      { caption: "Time", value: h.props.time, digits: 5 },
                      { caption: "BPM", value: h.props.bpm, digits: 4 },
                    ],
                    annunciators: h.props.path,
                  }),
                ),
                h.div
                  .class("player-dial")
                  .attr("data-dial", "scrub")
                  .children(
                    h.div.class("player-jog").children(
                      JogWheel(h, {
                        props: { label: "Scrub", valueText: h.props.track || "No track loaded" },
                        onEmit: (event) =>
                          event._tag === "Turned"
                            ? Action.Scrub({ seconds: event.turns * secondsPerTurn })
                            : Action.Hold({ held: event.held }),
                      }),
                    ),
                    Legend(h, "Scrub"),
                    h.span.pipe(css(reading)).children(h.props.track ? "Track" : "No track"),
                  ),
                h.div.class("player-dial").children(
                  h.div.class("player-jack").children(
                    Jack(h, {
                      props: {
                        label: "Line in",
                        connected: h.props.line === "Live",
                        pending: h.props.line === "Asking",
                        device: h.props.lineDevice,
                        signal: h.props.lineLevel,
                        feedback: true,
                      },
                      onEmit: ({ plugged }) => Action.LineIn({ plugged }),
                    }),
                  ),
                  Legend(h, "Line in"),
                  h.span.pipe(css(reading)).children(lineText(h.props.line)),
                ),
                h.div.class("player-dial").children(
                  h.div.class("player-knob").children(
                    Knob(h, {
                      key: "filter",
                      props: {
                        label: "Filter",
                        valueText: filterText(h.props.filter),
                        value: h.props.filter,
                        min: -1,
                        max: 1,
                        rest: 0,
                        taper: "Linear",
                      },
                      onEmit: ({ value }) => Action.Filter({ value }),
                    }),
                  ),
                  Legend(h, "Filter"),
                  h.span.pipe(css(reading)).children(filterText(h.props.filter)),
                ),
                h.div
                  .class("player-dial")
                  .attr("data-dial", "zoom")
                  .children(
                    h.div.class("player-knob").children(
                      Knob(h, {
                        key: "zoom",
                        props: {
                          label: "Zoom",
                          valueText: model.zoom.toFixed(3) + "×",
                          value: model.zoom,
                          min: 0.94,
                          max: 1.06,
                          rest: 1,
                          taper: "Linear",
                        },
                        onEmit: ({ value }) => Action.Zoom({ value }),
                      }),
                    ),
                    Legend(h, "Zoom"),
                    h.span.pipe(css(reading)).children(model.zoom.toFixed(3) + "×"),
                  ),
                h.div.class("player-dial").children(
                  h.div.class("player-level").children(
                    h.div.class("player-fader").children(
                      Fader(h, {
                        props: {
                          label: "Level",
                          valueText: Math.round(h.props.level * 100) + "%",
                          value: h.props.level,
                          min: 0,
                          max: 1,
                          rest: 1,
                          taper: "Linear",
                          orientation: "Vertical",
                          length: 84,
                          figures: levelDecibels,
                        },
                        onEmit: ({ value }) => Action.Level({ value }),
                      }),
                    ),
                    h.div.class("player-meters").children(
                      h.div.children(
                        Meter(h, {
                          label: "Left output",
                          level: h.props.left,
                          peak: h.props.leftPeak,
                          over: h.props.leftOver,
                          segments: 14,
                          orientation: "Vertical",
                        }),
                      ),
                      // The meters' scale, printed once between the two sides.
                      MeterScale(h, { orientation: "Vertical", marks: [-40, -24, -12, -6, 0] }),
                      h.div.children(
                        Meter(h, {
                          label: "Right output",
                          level: h.props.right,
                          peak: h.props.rightPeak,
                          over: h.props.rightOver,
                          segments: 14,
                          orientation: "Vertical",
                        }),
                      ),
                    ),
                  ),
                  Legend(h, "Level"),
                  h.span.pipe(css(reading)).children(Math.round(h.props.level * 100) + "%"),
                ),
              ),
            ),
            // How the unit is dressed, kept apart from what plays: behind a key, on switches.
            h.div.class("player-setup").children(
              h.span.class("player-setup-key").children(
                PushButton(h, {
                  key: "setup",
                  props: {
                    label: "Player setup",
                    legend: "SETUP",
                    shape: "Key",
                    ring: "#f4cc56",
                    lit: model.setup,
                    discloses: { panel: setupPanel, open: model.setup },
                  },
                  onEmit: { Pressed: () => Action.Setup(), Released: () => undefined },
                }),
              ),
              h.props.libraryOffered &&
                h.span.class("player-setup-key").children(
                  PushButton(h, {
                    key: "library",
                    props: {
                      label: "Music library",
                      legend: "LIBRARY",
                      shape: "Key",
                      ring: "#8fe08a",
                      lit: model.library,
                      discloses: { panel: libraryPanel, open: model.library },
                    },
                    onEmit: { Pressed: () => Action.Library(), Released: () => undefined },
                  }),
                ),
              h.div
                .id(setupPanel)
                .class("player-setup-panel")
                .attrs({
                  role: "group",
                  "aria-label": "Player setup",
                  hidden: model.setup ? undefined : "",
                })
                .children(
                  dress(
                    h,
                    "Case",
                    "Case",
                    cases.map((name) => caseTitles[name]),
                    caseTitles[model.kit],
                    (title) =>
                      Action.Kitted({
                        kit: cases.find((name) => caseTitles[name] === title) ?? "None",
                      }),
                  ),
                  dress(h, "Panel", "Panel colourway", colourways, model.colourway, (colourway) =>
                    Action.Dressed({ colourway }),
                  ),
                  dress(h, "Finish", "Panel finish", finishes, model.finish, (finish) =>
                    Action.Finished({ finish }),
                  ),
                ),
              h.span.class("player-close").children(
                PushButton(h, {
                  key: "close",
                  props: {
                    label: "Close session",
                    legend: "CLOSE SESSION",
                    shape: "Key",
                    ring: "#ff6265",
                    lit: false,
                  },
                  onEmit: { Pressed: () => Action.Close(), Released: () => undefined },
                }),
              ),
            ),
          ),
      )
      // Everything printed on the panel takes its ink, so it reads on a light colourway too.
      .pipe(css(reading));
    return model.kit === "None"
      ? panel
      : // The transport in its case: a grille that moves with what is heard, a badge, the panel.
        Cabinet(h, { label: "Player", kit: model.kit })
          .pipe(css(stood))
          .children(
            Handle(h, { kit: model.kit }),
            Feet(h, { kit: model.kit }),
            h.div.pipe(css(top)).children(
              h.span.pipe(css(lampWell)).children(Pilot(h, { on: h.props.beat })),
              // The cloth moves with the bass, as a cone would behind it.
              Grille(h, { kit: model.kit, drive: h.props.bass })
                .pipe(css(strip))
                .children(Badge(h, { text: brandName, kit: model.kit })),
              valved.includes(model.kit)
                ? Valve(h, { glow: Math.max(h.props.left, h.props.right) })
                : h.span.pipe(css(lampWell)),
            ),
            panel,
          );
  },
});
export const showFirstLight = (
  canvas: HTMLCanvasElement,
  status: HTMLOutputElement,
  query: URLSearchParams,
  onDropReady: (handler: (files: readonly File[]) => void) => void,
  offerRepair: (offer: RepairOffer | undefined) => void,
  onSkin: (handler: (skin: Skin) => void) => void,
) =>
  Effect.gen(function* () {
    const trace =
      query.get("source") === "recorded"
        ? yield* Effect.tryPromise({
            try: async () => {
              const response = await fetch(traceUrl);
              if (!response.ok) throw new Error("Recorded signal load failed");
              return new Float32Array(await response.arrayBuffer());
            },
            catch: (err) => ({ _tag: "Replay", message: String(err) }),
          })
        : undefined;
    // Historical Player captures use a bare probe URL. Normal playback uses authored values.
    const enhanced = query.get("profile") === "enhanced";
    // The music library is shown only where the address asks for it.
    const libraryOffered = query.has("library");
    const profile =
      !enhanced && query.has("probe") && query.get("profile") !== "authentic"
        ? "projectm-4.1.3"
        : "authentic";
    const perturb = query.get("control") ?? "none";
    const allowed: readonly string[] = ["none", "swap", "freeze", "clear", "tint"];
    let context: AudioContext | undefined;
    yield* Effect.addFinalizer(() =>
      Effect.promise(async () => {
        if (context && context.state !== "closed") await context.close();
      }),
    );
    const lifetime = yield* Effect.scope;
    let mixer: DjMixer | undefined;
    let dj: Effect.Success<ReturnType<typeof mountDj>> | undefined;
    const audioContext = Effect.try({
      try: () => (context ??= new AudioContext()),
      catch: (cause) => new TrackFailure({ message: String(cause) }),
    });
    // One line input, held by the Player's jack and the Rack's Line in: opened once by
    // whichever asks first, and let go of when neither holds it.
    const holdLine = yield* sharedInput(
      Effect.suspend(() => {
        const audio = (context ??= new AudioContext());
        return Effect.andThen(
          Effect.promise(() => audio.resume()),
          openLineIn(audio),
        );
      }),
    );
    const createMixer = Effect.fn("DJ.openMixer")(function* () {
      const audio = yield* audioContext;
      mixer = yield* Scope.provide(openDjMixer(audio), lifetime);
      return mixer;
    });
    const mixerEffect = yield* Effect.cached(createMixer());
    const tracksB = yield* ScopedRef.make<Track | undefined>(() => undefined);
    const tracks = yield* ScopedRef.make<Track | undefined>(() => undefined);
    // What a track turned to on deck A shows of itself, its picture's address made in this
    // ref's scope: let go when the next turn, or the next load, takes its place.
    const turnedTags = yield* ScopedRef.make<ShownTags>(() => ({}));
    const activeTrack = () => ScopedRef.getUnsafe(tracks);
    const loadB = yield* FiberHandle.makeRuntime<never>();
    let generation = 0;
    let beatsB: ReadonlyArray<BeatSpan> = [];
    // The beat deck A's waveform is gridded by: as followed, or one tempo throughout.
    let gridA: ReadonlyArray<BeatSpan> = [];
    let mediaB = {
      track: "",
      tags: {} as ShownTags,
      beatSpans: [] as ReadonlyArray<BeatSpan>,
      duration: 0,
      bpm: 0,
      lowWave: [] as readonly number[],
      highWave: [] as readonly number[],
    };
    let textA: string | undefined;
    // Where deck A's preset came from, and where the latest one asked for, perhaps still
    // loading, came from. It opens on the standard theme's own.
    let shownA: PresetOrigin = "Standard",
      askedA: PresetOrigin = "Standard",
      skin: Skin = "Standard";
    let bPresetRevision = 0;
    let previewingCue = false;
    // A live input, when one is plugged in. It takes over from the track as what the
    // picture and the meters read; the track, if there is one, is left as it was.
    let lineIn: LineIn | undefined,
      // The fiber that holds the input open. Interrupting it lets go of the device.
      listening: Fiber.Fiber<void> | undefined,
      lineState: LineState = "Empty",
      lineRevision = 0;
    const deckPcm = (pcm: Float32Array) => {
      const track = activeTrack();
      if (!track || !mixer) {
        pcm.fill(0);
        return 0;
      }
      mixer.readDeck("A", pcm);
      return track.audiblePosition();
    };
    const source = () =>
      lineIn?.read ??
      (previewingCue ? activeTrack()?.preview : activeTrack() ? deckPcm : undefined);
    let platter: Promise<void> | undefined;

    // What the meters show: the loudest sample each side has just played, after the fader.
    const heard = { left: 0, right: 0, bass: 0, beat: false };
    const peaks: { left: Peak; right: Peak } = {
      left: { level: 0, age: 0 },
      right: { level: 0, age: 0 },
    };
    const overs: { left: Over; right: Over } = { left: notOver, right: notOver };
    const meterPcm = new Float32Array(1600);
    let lastOutputPosition: number | undefined;
    let shape: ReturnType<typeof envelope> = { low: [], high: [] };
    let bpm: number | undefined,
      // Seconds into the track that a beat falls on.
      beatOffset = 0,
      // The beat as it goes through the track, where it could be followed.
      beats: ReadonlyArray<BeatSpan> = [],
      shownTenth = -1;
    // A paused scratch can reach the output well after the hand has stopped moving.
    let followingHand = false;
    let zoomTrim = 1,
      level = 1,
      filter = 0;
    const properties = (preset: MilkPreset) => ({
      ...waveStyle(preset),
      input: firstLightInput(
        trace,
        allowed.includes(perturb) ? (perturb as Perturbation) : "none",
        {
          preset,
          get readPcm() {
            return source();
          },
          get zoomTrim() {
            return zoomTrim;
          },
        },
        profile,
      ),
    });
    const referenceGrid = enhanced && query.get("scale") === "reference";
    const balanced = referenceGrid && query.get("feedback") === "balanced";
    const initial = properties(builtIn);
    const session = yield* openGraphSession(
      canvas,
      initial.input,
      enhanced
        ? {
            format: "rgba16float",
            intermediates: [
              "target:warp",
              "target:flipped-rows",
              "target:geometry",
              "target:picture",
            ],
            reference: referenceGrid
              ? {
                  required: "target:warp",
                  composite: "target:composite",
                  shortSide: 1080,
                  maxLongSide: 3840,
                }
              : undefined,
            smoothDisplay: query.get("aa") === "display",
          }
        : undefined,
    );
    // Only an explicit stopped cue reads the file. A moving platter always uses the output tap.
    function drawCue() {
      previewingCue = !activeTrack()?.playing();
      try {
        session.step();
      } finally {
        previewingCue = false;
      }
    }
    let drawAfterCommit = false;
    const { host, container } = makeHost(
      () => {},
      (stages, input) => {
        session.reconcile(stages, input);
        if (drawAfterCommit && stages.length) {
          drawAfterCommit = false;
          session.reset();
          drawCue();
        }
      },
    );
    const root = yield* Renderer.mount(VisualScene, initial, container).pipe(
      Effect.provide(Renderer.layer(host)),
      Effect.provideService(GpuTarget, { kind: "MlekoGpuTarget" }),
    );
    const stop = yield* Deferred.make<void>();
    let closed = false,
      presetRevision = 0,
      repairRevision = 0;
    let usesRecordedSignals = !!trace;
    let tagsA: ShownTags = {};
    let pathA: PathOf = () => noPath;
    // The output device's rate, where it has changed since the Player opened its audio.
    let deviceRate: number | undefined;
    let trackName = "",
      presetName = "First Light";
    // What the display reads: the playhead to a tenth of a second and the track's tempo.
    // Tenths that have passed, never rounded up: 59.96 is 0:59.9, not 0:60.0.
    const clock = (seconds: number) => {
      const tenths = Math.floor(seconds * 10 + 1e-6);
      const minutes = Math.floor(tenths / 600);
      return `${minutes}:${((tenths - minutes * 600) / 10).toFixed(1).padStart(4, "0")}`;
    };
    const readings = () => {
      const track = activeTrack();
      return {
        generation,
        djVisible: dj?.mode === "DJ",
        mixed: dj?.enabled === true && dj.mode === "Player",
        libraryOffered,
        level,
        filter,
        track: trackName,
        tags: tagsA,
        load: loads.A,
        preset: presetTitle(presetName),
        presetLoad: ports.of("A"),
        playing: track ? track.playing() : session.stats().running,
        time: track ? clock(track.position()) : "-:--.-",
        bpm: bpm === undefined ? "---.-" : bpm.toFixed(1),
        path: waitingOn(pathA(deviceRate), track?.waiting() ?? false),
        low: shape.low,
        high: shape.high,
        grid: deckGrid(
          gridA,
          track?.duration ?? 0,
          dj?.beatCount("A") ?? 1,
          dj?.downbeat("A") ?? null,
        ),
        progress: track ? track.position() / track.duration : 0,
        span: track ? `${clock(track.position())} of ${clock(track.duration)}` : "No track loaded",
        left: heard.left,
        right: heard.right,
        leftPeak: peaks.left.level,
        rightPeak: peaks.right.level,
        leftOver: overs.left.lit,
        rightOver: overs.right.lit,
        line: lineState,
        lineDevice: lineIn?.device ?? "",
        lineLevel: lineIn?.level() ?? 0,
        bass: heard.bass,
        beat: heard.beat,
      };
    };
    // Whether the lamp is lit at `seconds`: by the beat as followed through the track,
    // or, where it could not be followed, by one beat and the track's tempo overall.
    const onBeat = (seconds: number, overall: number) => {
      const span = beatSpanAt(beats, seconds);
      return span === undefined
        ? beatLit(seconds - beatOffset, overall)
        : beatLit(seconds - span.beat, span.bpm);
    };
    function meter(frameDelta: number) {
      const track = activeTrack();
      const delta = Math.min(100, frameDelta);
      const shown = () =>
        `${heard.left.toFixed(3)} ${heard.right.toFixed(3)} ${peaks.left.level.toFixed(3)} ${peaks.right.level.toFixed(3)} ${overs.left.lit} ${overs.right.lit} ${heard.bass.toFixed(2)} ${heard.beat}`;
      const before = shown();
      const position = track?.position() ?? -1;
      const read = lineIn?.read ?? (track ? deckPcm : undefined);
      const trackTime = read?.(meterPcm);
      const masterTime = !lineIn && dj?.enabled ? mixer?.readMaster(meterPcm) : undefined;
      const heardAt = trackTime ?? masterTime;
      if (heardAt !== undefined) {
        let left = 0,
          right = 0;
        for (let i = 0; i < meterPcm.length; i += 2) {
          left = Math.max(left, Math.abs(meterPcm[i]!));
          right = Math.max(right, Math.abs(meterPcm[i + 1]!));
        }
        heard.left = meterFall(heard.left, left, delta);
        heard.right = meterFall(heard.right, right, delta);
        overs.left = holdOver(overs.left, left, delta);
        overs.right = holdOver(overs.right, right, delta);
        // The low end is doubled: a bass note at full level is about half of full scale
        // once the two sides are averaged and the top rolled off.
        // The window is the picture's 800 frames at 48 kHz, whatever rate the audio runs at.
        heard.bass = meterFall(heard.bass, Math.min(1, lowBand(meterPcm, 48000) * 2), delta);
        // Only a track has a tempo and a place in it to keep time by.
        heard.beat =
          !lineIn && track?.playing() === true && bpm !== undefined && onBeat(heardAt, bpm);
      } else {
        heard.bass = meterFall(heard.bass, 0, delta);
        heard.beat = false;
        heard.left = meterFall(heard.left, 0, delta);
        heard.right = meterFall(heard.right, 0, delta);
        overs.left = holdOver(overs.left, 0, delta);
        overs.right = holdOver(overs.right, 0, delta);
      }
      peaks.left = holdPeak(peaks.left, heard.left, delta);
      peaks.right = holdPeak(peaks.right, heard.right, delta);
      const after = shown();
      // The transport is only redrawn when a meter would look different.
      const tenth = Math.floor(position * 10);
      if (after !== before || tenth !== shownTenth) {
        shownTenth = tenth;
        controls.setProps(readings());
      }
      if (
        !lineIn &&
        followingHand &&
        (heardAt !== lastOutputPosition || after !== before) &&
        !session.stats().running
      )
        session.step();
      lastOutputPosition = heardAt;
    }
    function describe() {
      controls.setProps(readings());
      document.querySelector("#now-playing")!.textContent =
        presetName +
        (dj?.enabled && dj.mode === "Player" ? " · DJ mix / " : " / ") +
        (lineIn
          ? "line in · " + lineIn.device
          : trackName || (usesRecordedSignals ? "recorded signals" : "synthetic stereo"));
      if (dj?.enabled && !lineIn && dj.mode === "Player")
        document.querySelector("#now-playing")!.textContent = dj.describeMix();
      canvas.setAttribute("aria-label", presetName + " audio-reactive visualisation");
    }
    const detail = (error: unknown) =>
      typeof error === "object" && error !== null && "message" in error
        ? String(error.message)
        : String(error);
    const audioFailure = (error: unknown) => new TrackFailure({ message: detail(error) });
    const decodeIn = (audio: AudioContext, part: ArrayBuffer) =>
      Effect.tryPromise({ try: () => audio.decodeAudioData(part), catch: audioFailure });
    /**
     * A long MP3 or FLAC's first `cut` bytes, decoded alone so they can play while the rest
     * decodes. Decoding takes the bytes it is given, so the opening is decoded from a copy
     * of its own. One that will not decode alone is left out, and the whole decoded at once.
     */
    const openingIn = (audio: AudioContext, bytes: ArrayBuffer, cut: number) =>
      decodeIn(audio, bytes.slice(0, cut)).pipe(
        Effect.map(withoutEdge),
        Effect.tapError((error) => Effect.logWarning("Decoding the whole track at once", error)),
        Effect.orElseSucceed(() => undefined),
      );
    /**
     * The whole of a track that opened on its opening, decoded. Where the rest cannot be
     * had, or will not decode, the opening is all there is: the track is told to end
     * there, not wait, and the load fails saying how much of it came.
     */
    const restIn = (
      track: Track,
      audio: AudioContext,
      bytes: ArrayBuffer,
      rest: Effect.Effect<ArrayBuffer, TrackFailure> | undefined,
    ) =>
      Effect.flatMap(rest ?? Effect.sync(() => bytes), (all) => decodeIn(audio, all)).pipe(
        Effect.tapError(() => track.endAtOpening),
        Effect.mapError(
          (failure) =>
            new TrackFailure({
              message: `only its first ${Math.round(track.duration)} s arrived (${failure.message})`,
            }),
        ),
      );
    /**
     * The rest of a load, behind a deck whose track already plays: the whole track, unless
     * it was decoded at once, then what analysis finds in it.
     */
    const finishLoad = (
      side: "A" | "B",
      track: Track,
      audio: AudioContext,
      bytes: ArrayBuffer,
      // All of the track's bytes, where `bytes` is only its head: fetched from its library here.
      rest: Effect.Effect<ArrayBuffer, TrackFailure> | undefined,
      whole: AudioBuffer | undefined,
    ) =>
      Effect.gen(function* () {
        // Until it is analysed, the track's load is not over, and can still fail.
        const decoded = whole ?? (yield* restIn(track, audio, bytes, rest));
        if (whole === undefined) {
          yield* track.extend(decoded);
          if (side === "B") mediaB = { ...mediaB, duration: decoded.duration };
          yield* reached("extended", { seconds: decoded.duration });
        }
        const found = yield* analyseTrack(decoded);
        yield* reached("analysed");
        settle(side, track, found);
      });
    // A browser can hold sound back, by its autoplay rules or for want of an output it can
    // open, and then never settles the resume. Its promise cannot be called off, so this
    // settles on whichever comes first, the resume or two seconds, and says which.
    const resumeWithin = (audio: AudioContext) =>
      Effect.callback<void, TrackFailure>((callback) => {
        // Whichever comes second is ignored.
        let settled = false;
        const resume = (outcome: Effect.Effect<void, TrackFailure>) => {
          if (settled) return;
          settled = true;
          callback(outcome);
        };
        const held = setTimeout(
          () =>
            resume(
              Effect.fail(
                new TrackFailure({
                  message: `the browser is holding the sound back (audio ${audio.state}); check it may play sound here`,
                }),
              ),
            ),
          2000,
        );
        audio.resume().then(
          () => {
            clearTimeout(held);
            resume(Effect.void);
          },
          (error: unknown) => {
            clearTimeout(held);
            resume(Effect.fail(audioFailure(error)));
          },
        );
        return Effect.sync(() => clearTimeout(held));
      });
    const readFile = (file: File) =>
      Effect.tryPromise({ try: () => file.arrayBuffer(), catch: audioFailure });
    /**
     * How much of a library's track to hold before deciding it cannot stream, and how much
     * a deck is readied on where it cannot: today's head.
     */
    const headBytes = 1536 * 1024;
    /** How much of a streamed track is decoded before its deck is ready (ADR 0032, slice 4a). */
    const startSeconds = 1;
    const loadSteps = (
      file: Take,
      side: "A" | "B",
      reach: (stage: LoadStage) => Effect.Effect<void>,
      ready: () => void,
      failed: (error: TrackFailure) => Effect.Effect<void>,
      // What is known of the track already, such as from the library it came from.
      given?: TrackTags,
    ) =>
      Effect.gen(function* () {
        yield* reached("load started", { name: file.name, side, bytes: sizeOf(file) });
        yield* reach("starting audio");
        // The pickers offer MP3, WAV and FLAC, as a library may send. The demo's
        // synthesised tracks arrive as WAV.
        if (!/\.(mp3|wav|flac)$/i.test(file.name))
          return yield* Effect.fail(
            new TrackFailure({ message: "Choose an MP3, WAV or FLAC file" }),
          );
        status.textContent = "Decoding " + file.name;
        const audio = yield* Effect.try({
          try: () => (context ??= new AudioContext()),
          catch: audioFailure,
        });
        yield* Effect.tryPromise({
          try: () =>
            (platter ??= audio.audioWorklet.addModule(platterUrl).catch((error) => {
              platter = undefined;
              throw error;
            })),
          catch: audioFailure,
        });
        const bus = yield* mixerEffect;
        yield* reach("decoding");
        // The demo's own tracks are tagged here, and a library's by what it says of them.
        // Any other file is read for its tags.
        const tags = given ?? demoTags(file.name) ?? (isPicked(file) ? yield* tagsOf(file) : {});
        let shown: ShownTags = {};
        // The picture's address is made in the track's own scope, so it lasts as long as
        // the track does, and the last track's goes when this one has taken its place.
        const dressed = showTags(tags).pipe(
          Effect.map((made) => {
            shown = made;
          }),
        );
        /**
         * Puts the track `opened` makes on the deck, in place of the last, dressed and watched
         * for each time the deck starves while it holds the track, and says the deck is ready.
         * A superseding command can interrupt the decode. Once the new scope replaces the old
         * one, its transport and label are published together, even if another file has just
         * arrived.
         */
        const placed = (
          opened: Effect.Effect<Track, TrackFailure, Scope.Scope>,
          duration: number,
          path: PathOf,
        ) =>
          ScopedRef.set(
            side === "A" ? tracks : tracksB,
            opened.pipe(
              Effect.tap((track) => Effect.andThen(dressed, underrunsMarked(track, side))),
            ),
          ).pipe(
            Effect.andThen(() =>
              Effect.sync(() => {
                ready();
                // Its tempo, beat and waveform come once the whole track is analysed.
                if (side === "B") {
                  beatsB = [];
                  mediaB = {
                    track: file.name,
                    tags: shown,
                    beatSpans: [],
                    duration,
                    bpm: 0,
                    lowWave: [],
                    highWave: [],
                  };
                  dj?.loaded("B");
                  status.textContent = "Deck B · " + file.name + " ready";
                  return;
                }
                bus.setLevel("A", level);
                bus.setFilter("A", filter);
                followingHand = false;
                // A track queued on the last deck went with it.
                letGoOfTurns();
                generation++;
                trackName = file.name;
                tagsA = shown;
                pathA = path;
                bpm = undefined;
                beatOffset = 0;
                beats = [];
                gridA = [];
                shape = { low: [], high: [] };
                dj?.loaded("A");
                if (!lineIn) {
                  session.pause();
                  session.reset();
                  drawCue();
                }
                describe();
                status.textContent = file.name + " ready · Press Play";
              }),
            ),
            Effect.uninterruptible,
          );
        /** The deck's track, once it is in place. */
        const placedTrack = Effect.sync(() =>
          (side === "A" ? activeTrack : () => ScopedRef.getUnsafe(tracksB))(),
        );
        /**
         * Puts the track `opened` makes on the deck, in place of the last, dressed and watched
         * for each time the deck starves while it holds the track, says the deck is ready, and
         * gives the track. A superseding command can interrupt the decode. Once the new scope
         * replaces the old one, its transport and label are published together, even if
         * another file has just arrived.
         */
        const install = (
          opened: Effect.Effect<Track, TrackFailure, Scope.Scope>,
          duration: number,
          path: PathOf,
        ) =>
          Effect.gen(function* () {
            yield* placed(opened, duration, path);
            yield* reached("ready", { name: file.name, side });
            return yield* placedTrack;
          });
        /**
         * Today's path, for a file in hand and a library's track that cannot stream: an
         * opening decoded alone where the file is long, and the whole once it is all here.
         * Gives the rest of the load, to go on behind the ready deck.
         */
        const fromBytes = (
          bytes: ArrayBuffer,
          toCome: Effect.Effect<ArrayBuffer, TrackFailure> | undefined,
          size: number,
        ) =>
          Effect.gen(function* () {
            yield* reached("decode started", { bytes: bytes.byteLength, of: size });
            // Read before decoding, which takes the bytes for its own.
            const source = sourceFormat(new Uint8Array(bytes));
            const cut = openingBytes(new Uint8Array(bytes), undefined, size);
            const opening = cut === undefined ? undefined : yield* openingIn(audio, bytes, cut);
            // Decoded at once where there is no opening, and otherwise once the deck is ready.
            const whole =
              opening === undefined
                ? yield* decodeIn(audio, toCome === undefined ? bytes : yield* toCome)
                : undefined;
            const first = opening ?? whole!;
            // The rate is the audio's own, which is the output device's (ADR 0033).
            yield* reached("decoded", {
              seconds: first.duration,
              opening: opening ? 1 : 0,
              rate: first.sampleRate,
            });
            const track = yield* install(
              openTrack(audio, first, bus.inputs[side], bus.beats[side], opening === undefined),
              first.duration,
              // The file's own head says what it is; the browser decodes it to the device's rate.
              (device) => signalPath(source, audio.sampleRate, device),
            );
            return track && finishLoad(side, track, audio, bytes, toCome, whole);
          });
        /**
         * The rest of a streamed track, behind its ready deck: each piece appended as it is
         * decoded, then the whole analysed. Where the rest cannot be had, what came is all
         * there is: the track ends there, and the load fails saying how much of it came.
         */
        const restStreamed = (
          track: Track,
          next: Effect.Effect<ReadonlyArray<Piece> | void, TrackFailure>,
          finished: boolean,
          room: { readonly getChannelData: (channel: number) => Float32Array<ArrayBuffer> },
          rate: number,
        ) =>
          Effect.gen(function* () {
            for (let ended = finished; !ended;) {
              const pieces = yield* next;
              if (pieces === undefined) ended = true;
              else for (const piece of pieces) yield* track.append(piece);
            }
            // A track that stopped short of its length ends where it stopped.
            yield* track.endAtOpening;
            if (side === "B") mediaB = { ...mediaB, duration: track.duration };
            yield* reached("extended", { seconds: track.duration });
            const filled = Math.round(track.arrived() * rate);
            const found = yield* analyseTrack({
              sampleRate: rate,
              getChannelData: (channel) => room.getChannelData(channel).subarray(0, filled),
            });
            yield* reached("analysed");
            settle(side, track, found);
          }).pipe(
            Effect.tapError(() => track.endAtOpening),
            Effect.mapError(
              (failure) =>
                new TrackFailure({
                  message: `only its first ${Math.round(track.arrived())} s arrived (${failure.message})`,
                }),
            ),
          );
        /**
         * A library's track, read as it comes in one request whose read lives in `scope`.
         * Where its head says it can be, it is decoded a frame at a time and the deck is
         * readied on its first second; where not, it goes today's path on the same bytes.
         * Gives the rest of the load.
         */
        const readLibrary = (take: Arriving, scope: Scope.Closeable) =>
          Effect.gen(function* () {
            const total = Option.getOrUndefined(take.total);
            const opened = Stream.toPull(take.bytes).pipe(Scope.provide(scope));
            const pull = yield* opened;
            const chunk = pull.pipe(
              Pull.catchDone(() => Effect.void),
              Effect.mapError((failure) => new TrackFailure({ message: failure.reason })),
            );
            const splitter = arrivingFrames();
            const held: Array<Uint8Array> = [];
            const early: Array<ReturnType<typeof splitter.push>["frames"][number]> = [];
            let heldBytes = 0;
            let ended = false;
            let head: ReturnType<typeof splitter.push>["head"];
            /** Holds what came, and cuts it into frames as it comes. */
            const hold = (chunks: ReadonlyArray<Uint8Array> | void) => {
              if (chunks === undefined) return void (ended = true);
              for (const bytes of chunks) {
                held.push(bytes);
                heldBytes += bytes.length;
                const part = splitter.push(bytes);
                head ??= part.head;
                early.push(...part.frames);
              }
            };
            while (head === undefined && !ended && heldBytes < headBytes) hold(yield* chunk);
            const decision =
              head === undefined || ended
                ? "it was in hand whole, or its head said nothing"
                : streamable(head, audio.sampleRate, total);
            const streams =
              head !== undefined && typeof decision !== "string" && (yield* decodes(head));
            if (!streams || typeof decision === "string") {
              yield* Effect.logInfo(
                `Decoding ${take.name} whole: ${typeof decision === "string" ? decision : "this browser's decoder refused it"}`,
              );
              while (!ended && heldBytes < headBytes) hold(yield* chunk);
              const all = Effect.sync(() => joined(held).buffer);
              const rest = Effect.andThen(
                Effect.whileLoop({ while: () => !ended, body: () => chunk, step: hold }),
                all,
              );
              return yield* fromBytes(
                joined(held).buffer,
                ended ? undefined : rest,
                total ?? heldBytes,
              );
            }
            // The head is decided: what is held goes on as frames, and is let go.
            held.length = 0;
            yield* reached("decode started", { bytes: heldBytes, of: total ?? 0, streamed: 1 });
            const rate = audio.sampleRate;
            const frames = Stream.concat(
              Stream.fromIterable(early),
              Stream.fromPull(Effect.sync(() => pull)).pipe(
                Stream.mapError((failure) => new Error(failure.reason)),
                Stream.flatMap((bytes) => Stream.fromIterable(splitter.push(bytes).frames)),
                Stream.concat(Stream.suspend(() => Stream.fromIterable(splitter.end().frames))),
              ),
            );
            // Decoded off the page, by a worker of its own for this track.
            const decoding = Stream.toPull(decodeInWorker(decision, frames)).pipe(
              Scope.provide(scope),
            );
            const pieces = yield* decoding;
            const next = pieces.pipe(
              Pull.catchDone(() => Effect.void),
              Effect.mapError(audioFailure),
            );
            // Its first second, decoded before the deck is readied on it.
            const opening: Array<Piece> = [];
            let have = 0;
            let finished = false;
            while (!finished && have < startSeconds * rate) {
              const got = yield* next;
              if (got === undefined) finished = true;
              else
                for (const piece of got) {
                  opening.push(piece);
                  have += piece.left.length;
                }
            }
            yield* reached("decoded", { seconds: have / rate, opening: 1, rate, streamed: 1 });
            const room = roomFor(decision.length, rate, decision.head.numberOfChannels > 1);
            const track = yield* install(
              openArrivingTrack(audio, room, bus.inputs[side], bus.beats[side]),
              room.duration,
              (device) => signalPath(decision.head, audio.sampleRate, device),
            );
            if (!track) return undefined;
            for (const piece of opening) yield* track.append(piece);
            return restStreamed(track, next, finished, room, rate);
          });
        /** A library's track, its read closed once the load is over, or once it fails. */
        const fromLibrary = (take: Arriving) =>
          Effect.gen(function* () {
            // The read outlives this load's own steps: it goes on behind the ready deck.
            const scope = yield* Scope.make();
            const reading = readLibrary(take, scope).pipe(
              Effect.onExit((exit) =>
                Exit.isSuccess(exit) && exit.value !== undefined
                  ? Effect.void
                  : Scope.close(scope, exit),
              ),
            );
            const rest = yield* reading;
            return rest?.pipe(Effect.ensuring(Scope.close(scope, Exit.void)));
          });
        const rest = isPicked(file)
          ? yield* fromBytes(yield* readFile(file), undefined, file.size)
          : yield* fromLibrary(file);
        // The rest goes on behind the deck. A later load on this deck interrupts it.
        if (rest) yield* FiberHandle.run(settling[side], rest.pipe(Effect.catch(failed)));
      });
    // Deck by deck, the work still going on behind a track that is already playable.
    const settling = { A: yield* FiberHandle.make(), B: yield* FiberHandle.make() };
    /** Gives a deck's track the tempo, beat and waveform its analysis found. */
    const settle = (
      side: "A" | "B",
      track: Track,
      { tempo, offset, spans, waveform }: Effect.Success<ReturnType<typeof analyseTrack>>,
    ) => {
      // The beat for the deck's gate to keep: followed through the track where it could be,
      // else one beat and the track's tempo overall, else none.
      const grid =
        spans.length > 0 || tempo === undefined ? spans : [{ from: 0, bpm: tempo, beat: offset }];
      track.setGrid(grid);
      if (side === "B") {
        beatsB = spans;
        mediaB = {
          ...mediaB,
          beatSpans: grid,
          bpm: tempo ?? 0,
          lowWave: waveform.low,
          highWave: waveform.high,
        };
        return;
      }
      bpm = tempo;
      beatOffset = offset;
      beats = spans;
      gridA = grid;
      shape = waveform;
      describe();
      if (!closed) controls.setProps(readings());
    };
    // Each deck's latest track load, as far as it has got. A load that a later one on the
    // same deck has superseded no longer speaks for the deck.
    const loads: Record<"A" | "B", TrackLoad> = { A: TrackLoad.Idle(), B: TrackLoad.Idle() };
    const loadTurns = { A: 0, B: 0 };
    // What each deck's port shows of its latest preset load: one going in, or one refused.
    // Deck A's is the Player's too; the desk reads both as it polls.
    const ports = presetLoads((side) => {
      if (side === "A" && !closed) controls.setProps(readings());
    });
    const loadAudio = (file: Take, side: "A" | "B" = "A", given?: TrackTags) =>
      Effect.suspend(() => {
        const turn = ++loadTurns[side];
        const mark = (load: TrackLoad) => {
          if (turn !== loadTurns[side]) return;
          loads[side] = load;
          // Deck A's slot in the Player shows each step; the desk reads both as it polls.
          if (side === "A" && !closed) controls.setProps(readings());
        };
        const reach = (stage: LoadStage) =>
          Effect.sync(() => mark(TrackLoad.Loading({ name: file.name, stage })));
        const failed = (error: TrackFailure) =>
          Effect.sync(() => {
            mark(TrackLoad.Failed({ name: file.name, reason: error.message }));
            status.textContent = file.name + " · " + error.message;
          });
        return loadSteps(
          file,
          side,
          reach,
          () => mark(TrackLoad.Ready({ name: file.name })),
          failed,
          given,
        ).pipe(Effect.catch(failed));
      });
    async function loadPreset(
      file: File,
      side: "A" | "B" = "A",
      origin: PresetOrigin = "Chosen",
      // The page's own preset, put in as it starts, loads without a word unless it fails.
      announce = true,
    ) {
      const selection = ++repairRevision;
      offerRepair(undefined);
      const revision = side === "A" ? ++presetRevision : ++bPresetRevision;
      const current = () =>
        !closed && revision === (side === "A" ? presetRevision : bPresetRevision);
      // A new preset going in ends whatever the port showed of the last refusal.
      ports.reach(side, file.name, "reading");
      if (side === "A") askedA = origin;
      let shown = false,
        failed = false;
      try {
        if (!/\.milk$/i.test(file.name)) throw new Error("Choose a .milk preset");
        if (file.size > maxMilkBytes) throw new Error("Preset exceeds 256 KiB");
        const text = await file.text();
        if (!current()) return;
        ports.reach(side, file.name, "compiling");
        if (side === "B") {
          if (dj?.enabled && (await dj.loadPreset(side, text)) && current()) {
            dj.setPresetName(side, file.name);
            status.textContent = "Loaded " + file.name;
          }
          return;
        }
        const imported = importMilk(
          text,
          source,
          () => zoomTrim,
          profile,
          enhanced ? "bounded" : "native",
          balanced ? "balanced" : referenceGrid,
        );
        const next = imported.kind === "graph" ? imported.scene : properties(imported.preset);
        if ("stages" in next) await session.prepare(next.stages);
        if (!current()) return;
        if (dj?.enabled && (!(await dj.loadPreset("A", text)) || !current())) return;
        drawAfterCommit = true;
        root.setProps(next);
        usesRecordedSignals = !!trace && !("stages" in next);
        textA = text;
        shownA = origin;
        shown = true;
        dj?.setPresetName("A", file.name);
        presetName = file.name;
        describe();
        if (announce) status.textContent = "Loaded " + file.name;
      } catch (error) {
        if (!current()) return;
        status.textContent = file.name + " · " + detail(error);
        failed = true;
        ports.fail(side, file.name + ": " + detail(error));
        if (origin === "Chosen" && /\.milk$/i.test(file.name) && file.size <= maxMilkBytes) {
          const copy = await repairedCopy(file).catch(() => undefined);
          if (copy && current() && selection === repairRevision) {
            status.textContent = file.name + " · Split identifier repair available";
            offerRepair({
              load: () => {
                if (current() && selection === repairRevision) void loadPreset(copy, side);
              },
            });
          }
        }
      } finally {
        // A load that came to nothing leaves deck A asking for what it still shows.
        if (side === "A" && !shown && current()) askedA = shownA;
        // The deck's latest load is over: its port shows the preset it plays, or the refusal.
        if (current() && !failed) ports.done(side);
      }
    }
    // The platter only turns while the audio context runs, and a browser may hold a
    // context suspended until the page is touched. A hand on the wheel is that touch.
    function wake() {
      if (context?.state === "suspended") void context.resume().catch(() => {});
    }
    const play = () =>
      Effect.gen(function* () {
        const track = activeTrack();
        if (track && context) {
          const audio = context;
          yield* reached("play asked");
          yield* resumeWithin(audio);
          if (track !== activeTrack()) return;
          if (dj?.enabled) track.playImmediate();
          else track.play();
          // The track starts with the context's next render; what it takes from there to the
          // speakers is the context's own latency, given here in seconds.
          yield* reached("sounding", {
            outputLatency: audio.outputLatency,
            baseLatency: audio.baseLatency,
          });
          status.textContent = "Playing " + trackName;
        }
        // With no track the pictures still move, on a signal of their own that is not heard,
        // so say why nothing is.
        if (!track && !lineIn && !dj?.enabled)
          status.textContent = "No track loaded · Load an MP3 to hear it, or press Demo";
        if (!lineIn) dj?.playerVisual?.resume();
        // In the Rack, the Rack's own pictures are the ones that play.
        if ((!dj?.enabled || lineIn) && dj?.mode !== "Rack") session.resume();
        controls.setProps(readings());
      }).pipe(
        Effect.catch((error) =>
          Effect.sync(() => {
            status.textContent = "Playback failed · " + error.message;
          }),
        ),
      );
    // A track chosen in the Player takes deck A from a running demo. The demo's own
    // tracks arrive this way too, while it is still loading, and take nothing.
    const loadOwnTrack = (file: Take, given?: TrackTags) =>
      Effect.gen(function* () {
        dj?.takeOver();
        return yield* loadAudio(file, "A", given);
      });
    // The track read ahead to follow deck A's on the sample, once it is queued there
    // (docs/adr/0032-listening-like-a-streaming-service.md, slice 3c), and the scope its
    // picture's address lives in. A turned track's picture lives until the next takes its place.
    let nextUp:
      | {
          readonly name: string;
          readonly given: TrackTags;
          readonly path: PathOf;
          readonly decoded: AudioBuffer;
          readonly track: Track;
        }
      | undefined;
    /** Lets the track queued on deck A go, unplayed. */
    const letGoOfQueued = () => {
      const track = nextUp?.track;
      nextUp = undefined;
      // Letting go sends nothing that can be refused, but a closed deck may already be gone.
      if (track) Effect.runFork(track.queue(undefined).pipe(Effect.orElseSucceed(() => undefined)));
    };
    /** Lets a queued track go, and the turned one's picture, as a new load replaces both. */
    const letGoOfTurns = () => {
      nextUp = undefined;
      Effect.runFork(ScopedRef.set(turnedTags, Effect.succeed({})));
    };
    /**
     * Decodes a track the library has read ahead, and queues it on deck A to follow the
     * track there on the sample. Where the deck has moved on meanwhile, it is let go: the
     * next is then asked for at the end, as any pick is.
     */
    const queueOwnNext = (take: Arriving, given: TrackTags) =>
      Effect.gen(function* () {
        const track = activeTrack();
        const audio = context;
        if (track === undefined || audio === undefined || dj?.enabled) return;
        const at = generation;
        const bytes = joined(yield* Stream.runCollect(take.bytes)).buffer;
        // Read before decoding, which takes the bytes for its own.
        const source = sourceFormat(new Uint8Array(bytes));
        const decoded = yield* decodeIn(audio, bytes);
        if (generation !== at || activeTrack() !== track) return;
        yield* track.queue(decoded);
        nextUp = {
          name: take.name,
          given,
          path: (device) => signalPath(source, audio.sampleRate, device),
          decoded,
          track,
        };
      }).pipe(Effect.orElseSucceed(() => undefined));
    /**
     * Deck A's track turned to the one queued after it, on the sample: the deck is shown
     * as that one's from here, without a stop, and its beat and waveform are found again.
     */
    const turnOver = () => {
      const up = nextUp;
      if (up === undefined || activeTrack() !== up.track) return;
      Effect.runSync(reached("turned", { generation }));
      nextUp = undefined;
      generation++;
      const turn = generation;
      trackName = up.name;
      tagsA = {};
      pathA = up.path;
      bpm = undefined;
      beatOffset = 0;
      beats = [];
      gridA = [];
      shape = { low: [], high: [] };
      describe();
      status.textContent = "Playing " + trackName;
      if (!closed) controls.setProps(readings());
      // Its picture is made in the turned track's own scope, and shown once it is.
      Effect.runFork(
        Effect.gen(function* () {
          yield* ScopedRef.set(turnedTags, showTags(up.given));
          const shown = yield* ScopedRef.get(turnedTags);
          if (turn !== generation || closed) return;
          tagsA = shown;
          describe();
          controls.setProps(readings());
        }),
      );
      Effect.runFork(
        FiberHandle.run(
          settling.A,
          analyseTrack(up.decoded).pipe(
            Effect.map((found) => settle("A", up.track, found)),
            Effect.orElseSucceed(() => undefined),
          ),
        ),
      );
    };
    const moveTransport = (action: typeof transportActions.Type) =>
      Effect.gen(function* () {
        dj?.takeOver();
        const track = activeTrack();
        followingHand = false;
        switch (action) {
          case "Resume":
            return yield* play();
          case "Pause":
            if (!lineIn) dj?.playerVisual?.pause();
            session.pause();
            if (dj?.enabled) track?.pauseImmediate();
            else track?.pause();
            controls.setProps(readings());
            if (track) status.textContent = "Paused " + trackName;
            return;
          case "Step":
            if (!lineIn) dj?.playerVisual?.pause();
            session.pause();
            track?.step();
            if (!lineIn) dj?.playerVisual?.step();
            drawCue();
            controls.setProps(readings());
            if (track) status.textContent = "Stepped " + trackName;
            return;
          case "Reset": {
            const replay = lineIn || dj?.enabled ? track?.playing() : session.stats().running;
            track?.reset();
            if (!lineIn) dj?.playerVisual?.reset();
            session.reset();
            drawCue();
            controls.setProps(readings());
            if (track && replay) return yield* play();
            if (track) status.textContent = trackName + " ready · Press Play";
            return;
          }
        }
      });
    // Pulls the plug: lets go of the input, and the picture goes back to the track.
    function unplug(said: string) {
      ++lineRevision;
      const held = listening;
      const track = activeTrack();
      const returnToStoppedTrack = lineIn && track && !track.playing();
      if (lineIn && !track) {
        heard.left = heard.right = heard.bass = 0;
        heard.beat = false;
        peaks.left = { level: 0, age: 0 };
        peaks.right = { level: 0, age: 0 };
        overs.left = overs.right = notOver;
      }
      lineIn = undefined;
      if (dj?.enabled) canvas.closest("main")!.dataset.program = "mixed";
      if (returnToStoppedTrack) {
        session.pause();
        session.step();
      }
      listening = undefined;
      lineState = "Empty";
      if (held) Effect.runFork(Fiber.interrupt(held));
      if (!closed) {
        status.textContent = said;
        describe();
      }
    }
    function plugIn() {
      const revision = ++lineRevision;
      // What happens to this plug only counts while it is still the one in the socket.
      const current = (act: () => void) =>
        Effect.sync(() => {
          if (!closed && revision === lineRevision) act();
        });
      lineState = "Asking";
      status.textContent = "Asking to listen";
      controls.setProps(readings());
      // The jack holds the input in this fiber.s scope: held while the fiber runs, let go of
      // when it ends, whether the cable is pulled, the plug is, or the page closes.
      listening = Effect.runFork(
        Effect.gen(function* () {
          const input = yield* holdLine;
          yield* current(() => {
            lineIn = input;
            if (dj?.enabled && dj.mode === "Player")
              canvas.closest("main")!.dataset.program = "line";
            lineState = "Live";
            status.textContent = "Listening to " + input.device;
            session.resume();
            describe();
          });
          yield* input.unplugged;
          yield* current(() => unplug("Line in was unplugged"));
        }).pipe(
          Effect.scoped,
          Effect.catch((failure) => current(() => unplug(lineInRefusal(failure)))),
        ),
      );
    }
    const mountControls = BrowserHost.mountEffect(
      Controls,
      readings(),
      document.querySelector("#controls")!,
      {
        onEmit: (a) => {
          if (a._tag === "Frame") {
            meter(a.delta);
            return;
          }
          if (a._tag === "Dropped") {
            dropPresets(a.files);
            return;
          }
          if (a._tag === "TrackTurned") {
            if (a.generation === generation) turnOver();
            return;
          }
          // The listener moves through the queue: the track queued on the deck is not the
          // next any more, and the deck lets it go.
          if (a._tag === "Chosen" || a._tag === "Next" || a._tag === "PlaceKnown") {
            letGoOfQueued();
            return;
          }
          if (a._tag === "TrackEnded") {
            if (a.generation === generation && !activeTrack()?.playing()) {
              if (!lineIn) {
                session.pause();
                session.step();
              }
              status.textContent = "Finished " + trackName + " · Play to replay";
            }
            return;
          }
          const track = activeTrack();
          // A step, a reset or a replay moves the needle from here, with no report.
          queueMicrotask(() => {
            if (!closed) controls.setProps(readings());
          });
          // Anything that moves deck A's track takes it from the demo. The dials do not.
          if (playerTakes.has(a._tag)) dj?.takeOver();
          switch (a._tag) {
            case "Preset":
              if (a.files[0]) void loadPreset(a.files[0]);
              break;
            case "LineIn":
              if (a.plugged) plugIn();
              else unplug("Line in unplugged");
              break;
            case "Zoom":
              zoomTrim = a.value;
              break;
            case "Level":
              level = a.value;
              mixer?.setLevel("A", level);
              break;
            case "Filter":
              filter = a.value;
              mixer?.setFilter("A", filter);
              break;
            case "Scrub":
              wake();
              followingHand = true;
              track?.scrub(a.seconds);
              break;
            case "Hold":
              wake();
              followingHand = true;
              track?.hold(a.held);
              break;
            case "Seek":
              if (!track) break;
              followingHand = false;
              wake();
              track.seek(a.position * track.duration);
              // A paused picture is drawn again from the new place.
              if (!session.stats().running) drawCue();
              break;
            case "Close":
              Deferred.doneUnsafe(stop, Effect.void);
              break;
          }
        },
      },
    ).pipe(
      Effect.provide(trackControlsLayer(loadOwnTrack, moveTransport, activeTrack)),
      // A song from a library loads as a file the user picked would.
      Effect.provide(libraryLayer(loadOwnTrack, queueOwnNext)),
      // The library's address and username are kept in the browser's own storage.
      Effect.provide(browserChoices),
    );
    const controls = yield* mountControls;
    // Where the output device changes to another rate, the display says the browser now
    // resamples to it; back at the Player's own rate, it says nothing more.
    const followingDevice = Stream.runForEach(outputRates, (rate) =>
      Effect.sync(() => {
        deviceRate = rate;
        if (!closed) controls.setProps(readings());
      }),
    );
    yield* Effect.forkScoped(followingDevice);
    // The Player's picture rests while the Rack shows its own; it wakes as it was left.
    let restingPicture = false;
    const rack = yield* mountRack({
      host: document.querySelector<HTMLElement>("#rack-view")!,
      read: (pcm) => {
        const read = source();
        if (read) return read(pcm);
        pcm.fill(0);
        return 0;
      },
      readings,
      transport: (action) => controls.send(Action[action]()),
      seek: (position) => controls.send(Action.Seek({ position })),
      loadTrack: (file) => controls.send(Action.Audio({ files: [file] })),
      presetA: () => (textA ? { name: presetName, text: textA } : undefined),
      line: holdLine.pipe(Effect.mapError(lineInRefusal)),
      // Deck A's beat as its waveform is gridded, counted and barred as DJ mode has it.
      beats: () => ({
        spans: activeTrack() ? gridA : [],
        count: dj?.beatCount("A") ?? 1,
        downbeat: dj?.downbeat("A") ?? null,
      }),
      status: (text) => {
        status.textContent = text;
      },
      statusLine: status,
    });
    dj = yield* mountDj({
      rack,
      track: (side) => (side === "A" ? activeTrack() : ScopedRef.getUnsafe(tracksB)),
      media(side) {
        const data =
          side === "B"
            ? mediaB
            : {
                track: trackName,
                tags: tagsA,
                beatSpans: gridA,
                duration: activeTrack()?.duration ?? 0,
                bpm: bpm ?? 0,
                lowWave: shape.low,
                highWave: shape.high,
              };
        const track = side === "B" ? ScopedRef.getUnsafe(tracksB) : activeTrack();
        const at = track?.playing() ? track.audiblePosition() : (track?.position() ?? 0);
        return { ...data, bpm: beatSpanAt(side === "B" ? beatsB : beats, at)?.bpm ?? data.bpm };
      },
      mixer: () => mixerEffect,
      currentMixer: () => mixer,
      resume: () => context!.resume(),
      loadTrack(side, file) {
        if (side === "A") controls.send(Action.Audio({ files: [file] }));
        else loadB(loadAudio(file, side));
      },
      trackLoad: (side) => loads[side],
      presetLoad: (side) => ports.of(side),
      loadPreset: (side, file) => loadPreset(file, side),
      loadHousePreset: () => loadPreset(houseFile(skin), "A", skin),
      currentPreset: () => textA,
      onMixDescription(text) {
        const label = document.querySelector("#now-playing");
        if (label && !lineIn && label.textContent !== text) label.textContent = text;
      },
      zoom: () => zoomTrim,
      level: () => level,
      filter: () => filter,
      channelA(l, f) {
        level = l;
        filter = f;
        controls.setProps(readings());
      },
      maxChannels: () => context?.destination.maxChannelCount ?? 0,
      status: (text) => {
        status.textContent = text;
      },
      active(view) {
        if (view === "Rack") {
          restingPicture ||= session.stats().running;
          session.pause();
        } else if (dj?.enabled) {
          restingPicture = false;
          if (lineIn && view === "Player") {
            canvas.closest("main")!.dataset.program = "line";
            session.resume();
          } else session.pause();
        } else if (restingPicture) {
          restingPicture = false;
          session.resume();
        }
        describe();
      },
    });
    yield* Effect.addFinalizer(() =>
      Effect.promise(async () => {
        closed = true;
        ports.dispose();
        if (listening) await Effect.runPromise(Fiber.interrupt(listening));
      }),
    );
    // The page's theme dresses the panel and, unless the user chose a preset, the picture.
    onSkin((next) => {
      skin = next;
      controls.send(Action.Skinned({ skin }));
      if (takesHousePreset(skin, askedA)) void loadPreset(houseFile(skin), "A", skin);
    });
    // A drop on the page, or on the Player's panel beside its slots, is a preset for deck A.
    function dropPresets(files: readonly File[]) {
      if (files.length !== 1) {
        ++presetRevision;
        ++repairRevision;
        offerRepair(undefined);
        askedA = shownA;
        status.textContent = "Drop one .milk preset at a time";
        return;
      }
      controls.send(Action.Preset({ files }));
    }
    onDropReady(dropPresets);
    if (query.has("probe")) {
      Object.assign(window, {
        mlekoGraph: { step: session.step, stats: session.stats },
        mlekoRackSession: { stats: rack.stats },
      });
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          Reflect.deleteProperty(window, "mlekoGraph");
          Reflect.deleteProperty(window, "mlekoRackSession");
        }),
      );
    }
    // The page opens on the theme's own preset, which is calm with no music playing. The
    // harness that measures the picture keeps the built-in one it measures against.
    if (!query.has("probe"))
      yield* Effect.promise(() => loadPreset(houseFile(skin), "A", skin, false));
    // A track picked while the page was starting can be ready already, and says so itself.
    if (loads.A._tag === "Idle" && loads.B._tag === "Idle") status.textContent = "Ready";
    if (query.get("clock") !== "manual") session.resume();
    // The Play key lights from the first frame the picture runs.
    controls.setProps(readings());
    dj.openLinkedView();
    const legacyFailure = Effect.catch(session.failure, (error) => {
      if (!dj?.enabled) return Effect.fail(error);
      status.textContent = "Player picture lost · DJ audio remains active · " + error.message;
      return Effect.never;
    });
    yield* Effect.raceFirst(Deferred.await(stop), legacyFailure);
  });
