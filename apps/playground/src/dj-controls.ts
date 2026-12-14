import { matchPitch } from "./tempo-match";
import {
  Fader,
  levelFigures,
  JogWheel,
  Legend,
  Pane,
  Knob,
  materialAttribute,
  Meter,
  MeterScale,
  PushButton,
  Pad,
  Sleeve,
  Slot,
  ProgramMemory,
  ProgramSkip,
  Toggle,
  Waveform,
  Lcd,
  Led,
  Ticker,
} from "@opsydyn/effect-knobs";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { colours } from "@mleko/audio";
import { brandName, wordmark } from "./brand/brand";
import { KeepChoice, oneOf, RecallChoice } from "./choices";
import { PresetLoadSchema, presetStatus } from "./preset-load";
import { programFile, programIndex, programNames } from "./programs";
import { barBeat, barBeats } from "./dj-beat";
import { deckKeys } from "./dj-layout";
import {
  BeatSpansSchema,
  deckGrid,
  ShownTagsSchema,
  sleeveStatus,
  TrackLoadSchema,
  trackStatus,
  trackTitle,
} from "./track-load";

const Side = Schema.Literals(["A", "B"]);
export type DjSide = typeof Side.Type;

const Control = Schema.Literals(["gain", "high", "mid", "low", "filter", "level", "pitch"]);
/** What both filter knobs add as they turn: nothing more, an echo or a gate. */
const Colour = Schema.Literals(colours);
const side = { side: Side };
const files = { ...side, files: Schema.Array(Schema.instanceOf(File)) };
const cue = { ...side, index: Schema.Number };
const actions = {
  Audio: files,
  Preset: files,
  Play: side,
  Cue: side,
  Pfl: side,
  Scrub: { ...side, seconds: Schema.Number },
  Hold: { ...side, held: Schema.Boolean },
  Nudge: { ...side, bend: Schema.Number },
  Seek: { ...side, position: Schema.Number },
  HotCue: cue,
  ClearCue: cue,
  MatchBpm: side,
  // Bar 1 is here: the deck's bars and phrases are counted from the beat at the playhead.
  Downbeat: side,
  BeatCount: { ...side, count: Schema.Literals([0.5, 1, 2]) },
  Adjust: { ...side, control: Control, value: Schema.Number },
  Colour: { colour: Colour },
  Crossfade: { value: Schema.Number },
  Headphones: {},
  CueMix: { value: Schema.Number },
  CueLevel: { value: Schema.Number },
  Fullscreen: {},
  EnterDisco: {},
  ExitDisco: {},
  ToggleDiscoControls: {},
};
const Events = UiSchema.TaggedEnum(actions);
export type DjAction = typeof Events.Type;

const Platter = Schema.Literals(["Classic", "Needle", "Halo", "Turntable"]);
type Platter = typeof Platter.Type;
// How each choice dresses the jog wheels. Classic is the hand's alone; the rest follow the track.
// Needle's wheels carry a tonearm, its stylus in the groove the track has reached. The decks
// are CD players, so Turntable's silver platter is a disc's and takes no arm.
const platters: Record<
  Platter,
  {
    readonly ring: "Segment" | "Needle" | "Halo";
    readonly surface: "Machined" | "Turntable";
    readonly follows: boolean;
    readonly arm: boolean;
  }
> = {
  Classic: { ring: "Segment", surface: "Machined", follows: false, arm: false },
  Needle: { ring: "Needle", surface: "Machined", follows: true, arm: true },
  Halo: { ring: "Halo", surface: "Machined", follows: true, arm: false },
  Turntable: { ring: "Halo", surface: "Turntable", follows: true, arm: false },
};
// The platter look is kept between visits under this key.
const platterKey = "mleko/dj/platter";
// What the desk's knobs, faders and switches do at a detent: a nudge in the hand, where the
// device can give one, and no click, which would be heard over the mix.
const detent = "Nudge" as const;
const setupPanel = "dj-setup-panel";
// Whether a place in the viewport is on the setup's key or its open panel. A press heard
// on the document says where it was and not what it was on.
const onSetup = (x: number, y: number) =>
  document.elementFromPoint(x, y)?.closest(".dj-setup") != null;
// One turn of the wheel scrubs this many seconds, which is also a record's turn at 33⅓ rpm.
const secondsPerTurn = 1.8;
const Message = UiSchema.TaggedEnum({
  ...actions,
  ArmClear: side,
  ChoosePlatter: { platter: Platter },
  PlatterRecalled: { platter: Platter },
  PlatterKept: { kept: Schema.Boolean },
  Setup: {},
  SetupClosed: {},
});
type UiMessage = typeof Message.Type;
type View = Html.H<UiMessage>;

const Deck = Schema.Struct({
  track: Schema.String,
  // What the track's tags say of it, its picture as an address.
  tags: ShownTagsSchema,
  // How far the deck's latest track load has got, as the session reports it.
  load: TrackLoadSchema,
  preset: Schema.String,
  // What the deck's port shows of its latest preset load, as the session reports it.
  presetLoad: PresetLoadSchema,
  playing: Schema.Boolean,
  duration: Schema.Number,
  position: Schema.Number,
  bpm: Schema.Number,
  beatCount: Schema.Literals([0.5, 1, 2]),
  // Where in the track, in seconds, the DJ set bar 1. Null until they do.
  downbeat: Schema.NullOr(Schema.Number),
  pitch: Schema.Number,
  // The beat as it was followed through the track: the waveform's grid is laid from it.
  beatSpans: BeatSpansSchema,
  lowWave: Schema.Array(Schema.Number),
  highWave: Schema.Array(Schema.Number),
  gain: Schema.Number,
  high: Schema.Number,
  mid: Schema.Number,
  low: Schema.Number,
  filter: Schema.Number,
  level: Schema.Number,
  pfl: Schema.Boolean,
  cues: Schema.Array(Schema.NullOr(Schema.Number)),
});
export type DjDeckProps = typeof Deck.Type;
const Desk = Schema.Struct({
  disco: Schema.Literals(["off", "shown", "hidden"]),
  A: Deck,
  B: Deck,
  crossfader: Schema.Number,
  colour: Colour,
  cueOutput: Schema.Boolean,
  canCueOutput: Schema.Boolean,
  cueMix: Schema.Number,
  cueLevel: Schema.Number,
  /** The desk's arrangement and the size of its unit in pixels, from the space it is given. */
  layout: Schema.Literals(["Wide", "Square", "Tall", "Low"]),
  unit: Schema.Number,
  /** Whole units of height the space has over what the arrangement was drawn for. */
  spare: Schema.Number,
  masterLeft: Schema.optionalKey(Schema.Number),
  masterRight: Schema.optionalKey(Schema.Number),
  /** The peak each side of the master has held, as an amplitude. */
  masterLeftPeak: Schema.optionalKey(Schema.Number),
  masterRightPeak: Schema.optionalKey(Schema.Number),
  /** Whether each meter's over lamp is lit: its signal has just been at full scale. */
  masterLeftOver: Schema.optionalKey(Schema.Boolean),
  masterRightOver: Schema.optionalKey(Schema.Boolean),
  channelAOver: Schema.optionalKey(Schema.Boolean),
  channelBOver: Schema.optionalKey(Schema.Boolean),
  /** What each channel is sending to the crossfader, after its fader, and the peak held. */
  channelA: Schema.optionalKey(Schema.Number),
  channelB: Schema.optionalKey(Schema.Number),
  channelAPeak: Schema.optionalKey(Schema.Number),
  channelBPeak: Schema.optionalKey(Schema.Number),
});
export type DjDeskProps = typeof Desk.Type;
const emptyDeck: DjDeckProps = {
  track: "",
  tags: {},
  load: { _tag: "Idle" },
  preset: "",
  presetLoad: { _tag: "Idle" },
  playing: false,
  duration: 0,
  position: 0,
  bpm: 0,
  beatCount: 1,
  downbeat: null,
  pitch: 0,
  beatSpans: [],
  lowWave: [],
  highWave: [],
  gain: 0,
  high: 0,
  mid: 0,
  low: 0,
  filter: 0,
  level: 1,
  pfl: false,
  cues: [],
};
export const initialDjDesk: DjDeskProps = {
  disco: "off",
  A: emptyDeck,
  B: emptyDeck,
  crossfader: 0,
  colour: "Filter",
  cueOutput: false,
  canCueOutput: false,
  cueMix: 0,
  cueLevel: 1,
  layout: "Wide",
  unit: 8,
  spare: 0,
};
// Fader travel in units, by arrangement. A fader's length is a number of pixels.
const travel = {
  Wide: { tempo: 17, level: 23, crossfader: 17 },
  // The square desk is the shortest for its width: its faders give height to the cards.
  Square: { tempo: 17, level: 17, crossfader: 44 },
  Tall: { tempo: 21, level: 19, crossfader: 44 },
  Low: { tempo: 17, level: 19, crossfader: 22 },
} as const;
const faderLength = (
  desk: Pick<DjDeskProps, "layout" | "unit">,
  fader: "tempo" | "level" | "crossfader",
) => Math.round(travel[desk.layout][fader] * desk.unit);

// What a wide desk prints beside its faders, where its unit is large enough to read it:
// a channel's level in decibels below full, and the tempo's range in percent.
const levelDecibels = levelFigures([0, 6, 12, 20]);
const tempoFigures = [
  { value: 8, label: "+8" },
  { value: 4, label: "+4" },
  { value: 0, label: "0" },
  { value: -4, label: "−4" },
  { value: -8, label: "−8" },
];
const scaleOn = <A>(desk: Pick<DjDeskProps, "layout" | "unit">, scale: A): A | {} =>
  desk.layout === "Wide" && desk.unit >= 7 ? scale : {};

const padColors = [
  "#ff6265",
  "#ffa650",
  "#f4cc56",
  "#8ac887",
  "#50c9bb",
  "#7fa9e4",
  "#ac90d5",
  "#dd94be",
];
/** A deck's set hot cues as marks for its waveform, each in the colour of its pad. */
export const cueMarks = (cues: ReadonlyArray<number | null>, duration: number) =>
  duration > 0
    ? cues.flatMap((position, index) =>
        position == null || index >= padColors.length
          ? []
          : [{ at: position / duration, color: padColors[index]! }],
      )
    : [];
const dials = [
  { control: "gain", caption: "Gain", min: -12, max: 12 },
  { control: "high", caption: "High", min: -24, max: 6 },
  { control: "mid", caption: "Mid", min: -24, max: 6 },
  { control: "low", caption: "Low", min: -24, max: 6 },
  { control: "filter", caption: "Filter", min: -1, max: 1 },
] as const;
const filterDial = dials[4];

function clock(seconds: number, tenths = false) {
  const ticks = Math.max(0, Math.floor(seconds * 10));
  const minutes = String(Math.floor(ticks / 600)).padStart(2, "0");
  const remaining = String(Math.floor(ticks / 10) % 60).padStart(2, "0");
  return minutes + ":" + remaining + (tenths ? "." + String(ticks % 10) : "");
}
const signed = (value: number, digits = 1) => (value >= 0 ? "+" : "") + value.toFixed(digits);
const percent = (value: number) => String(Math.round(value * 100)) + "%";
const badge = (h: View, deck: DjSide) =>
  h.span.class("dj-badge").attr("aria-hidden", "true").children(deck);

// The inks the desk's keys print their legends in, which a theme may change.
const deskInk = "var(--dj-ink)";
// Playing is green wherever the desk says so: the play key's ring and each deck's lamp.
// Orange is deck B's colour, so it is never also the colour of a state.
const playing = "#39e06a";
const discoInk = "var(--disco-ink, #ecefea)";
// What a library button asks of the desk: a message as it goes down, like hardware.
const onPress = (message: UiMessage) => ({
  Pressed: () => message,
  Released: () => undefined,
});
// The browser grants fullscreen only to a finished gesture, which on touch is the lift.
const onRelease = (message: UiMessage) => ({
  Pressed: () => undefined,
  Released: () => message,
});
// The beat count corrects the BPM shown, never the speed played.
const beatCounts = [
  { count: 0.5, legend: "½×" },
  { count: 1, legend: "1×" },
  { count: 2, legend: "2×" },
] as const;
const countLegend = (count: DjDeckProps["beatCount"]) =>
  beatCounts.find((entry) => entry.count === count)?.legend ?? "1×";

// A deck takes its track the way a player takes a disc: press the slot, or drop the
// file on it.
function discSlot(h: View, side: DjSide, deck: DjDeckProps, legend: string) {
  return h.span.class("dj-disc").children(
    Slot(h, {
      key: "disc-" + side,
      props: {
        label: "Load track for deck " + side,
        legend,
        media: "Disc",
        accept: [".mp3", "audio/mpeg"],
        status: trackStatus(deck.load, deck.track),
        accent: "var(--dj-side)",
      },
      onEmit: ({ files }) => Message.Audio({ side, files }),
    }),
  );
}

// The deck's preset stands in a cartridge port, its name on the label. A new one seats
// there while it goes in, and the old one stays under a red lamp while the port shows
// one it refused.
function cartridgePort(h: View, side: DjSide, deck: DjDeckProps) {
  return h.span.class("dj-cart").children(
    Slot(h, {
      key: "cart-" + side,
      props: {
        label: "Load preset for deck " + side,
        legend: "LOAD",
        media: "Cartridge",
        accept: [".milk"],
        status: presetStatus(deck.preset, deck.presetLoad),
        accent: "var(--dj-side)",
      },
      onEmit: ({ files }) => Message.Preset({ side, files }),
    }),
  );
}

// The deck's program memory: ten presets to hand, loaded as a chosen one is. Its keys
// stand in two rows of five, so each is a key a finger can find; the preset's port names
// what is loaded. On a wide desk they stand beside the tempo readings, on a low one under
// the waveform, and on the upright ones under the preset's port. Only the one the layout
// calls for is drawn. A desk with no room to draw ten that large has a pair of skip keys
// in their place, back and on through the same ten: on an upright desk drawn to the full
// height of its space, at the end of the port's line.
function programKeys(
  h: View,
  side: DjSide,
  deck: DjDeckProps,
  place: "beside" | "row",
  keys: "Ten" | "Skip",
) {
  const label = "Deck " + side + " programs";
  if (keys === "Skip")
    return h.div
      .class("dj-programs")
      .attr("data-place", place)
      .attr("data-keys", "skip")
      .children(
        ProgramSkip(h, {
          key: "skip-" + side,
          props: { label, names: programNames, selected: programIndex(deck.preset) },
          onEmit: ({ index }) => Message.Preset({ side, files: programFile(index) }),
        }),
      );
  return h.div
    .class("dj-programs")
    .attr("data-place", place)
    .attr("data-keys", "ten")
    .children(
      ProgramMemory(h, {
        key: "programs-" + side,
        props: {
          label,
          names: programNames,
          selected: programIndex(deck.preset),
          elsewhere: deck.preset,
          columns: 5,
          compact: true,
          alone: true,
        },
        onEmit: ({ index }) => Message.Preset({ side, files: programFile(index) }),
      }),
    );
}

function summary(
  h: View,
  side: DjSide,
  deck: DjDeckProps,
  { layout, unit, spare }: Pick<DjDeskProps, "layout" | "unit" | "spare">,
) {
  const title = trackTitle(deck.track, deck.tags);
  const status = !deck.track ? "Empty" : deck.playing ? "Playing" : "Paused";
  return h.section
    .class("dj-summary dj-card")
    .attr("data-side", side)
    .attr("aria-label", "Deck " + side + " track")
    .children(
      h.div.class("dj-heading").children(
        badge(h, side),
        h.h2.children(Legend(h, "Deck " + side, { size: "Large", tone: "Ink" })),
        // The low desk's waveform is too narrow for them, and its heading has the room.
        layout === "Low" && beatLamps(h, side, deck),
        // A lamp that is lit while the deck plays, and beside it the state in a word.
        h.span
          .class("dj-state")
          .attr("data-playing", String(deck.playing))
          .children(
            Led(h, { on: deck.playing, color: playing }),
            Legend(h, status, { tone: deck.playing ? "Ink" : "Dim" }),
          ),
      ),
      // The track's sleeve, and beside it what the track is called and the file it is.
      h.div.class("dj-track").children(
        h.div.class("dj-sleeve").children(
          Sleeve(h, {
            key: "sleeve-" + side,
            props: {
              label: "Deck " + side + " artwork",
              layout: "Cover",
              status: sleeveStatus(deck.load, deck.track, deck.tags),
            },
            onEmit: () => undefined,
          }),
        ),
        h.div.class("dj-track-words").children(
          h.div
            .class("dj-track-name")
            .attr("title", deck.track)
            // A long title travels across its line and back; none is cut short.
            .children(Ticker(h, { text: title || "No track loaded" })),
          h.div.class("dj-filename").children(Ticker(h, { text: deck.tags.artist ?? deck.track })),
        ),
      ),
      h.div
        .class("dj-wave")
        .attr("inert", deck.duration > 0 ? undefined : "")
        .children(
          Waveform(h, {
            key: "wave-" + side,
            props: {
              label: "Deck " + side + " position",
              valueText: clock(deck.position, true) + " of " + clock(deck.duration),
              low: deck.lowWave,
              high: deck.highWave,
              progress: deck.duration > 0 ? deck.position / deck.duration : 0,
              // Counted as the deck's beat count has it, so the bars are the DJ's bars.
              grid: deckGrid(deck.beatSpans, deck.duration, deck.beatCount, deck.downbeat),
              // Each hot cue that is set, where it lies in the track and in its pad's colour.
              marks: cueMarks(deck.cues, deck.duration),
            },
            onEmit: ({ position }) => Message.Seek({ side, position }),
          }),
          h.div.class("dj-clock").children(
            // The zero a track starts from, where there is room to print it; and on the
            // upright desks, whose mixer has no heading to carry them, the deck's beat lamps
            // in its place, at the same spot under each waveform.
            layout === "Wide" && h.span("00:00"),
            (layout === "Tall" || layout === "Square") && beatLamps(h, side, deck),
            h.strong(clock(deck.position, true)),
            // What is left to play, as a deck's display counts it down.
            h.span
              .class("dj-remain")
              .attr("title", "Remaining")
              .children("−" + clock(deck.duration - deck.position)),
          ),
        ),
      // What the deck reads of its track, on its own display in the deck's colour. Each
      // readout keeps its width, so a changing tempo does not shift the one beside it.
      h.div.class("dj-facts").children(
        Lcd(h, {
          label: "Deck " + side + " tempo readings",
          ink: "var(--dj-side)",
          readouts: [
            // Unlit until a tempo is found.
            { caption: "BPM", value: deck.bpm > 0 ? deck.bpm.toFixed(1) : "", digits: 4 },
            { caption: "Pitch", value: signed(deck.pitch, 2), unit: "%", digits: 4 },
          ],
        }),
        layout === "Wide" && programKeys(h, side, deck, "beside", deckKeys(layout, unit, spare)),
      ),
      h.div
        .class("dj-preset")
        .children(
          h.strong.children(Legend(h, "Preset")),
          cartridgePort(h, side, deck),
          layout !== "Wide" && programKeys(h, side, deck, "row", deckKeys(layout, unit, spare)),
        ),
    );
}

function crossfader(h: View, value: number, length: number, key = "crossfader") {
  return Fader(h, {
    key,
    props: {
      label: "Crossfader",
      valueText: "A " + percent(1 - value) + " · B " + percent(value),
      value,
      min: 0,
      max: 1,
      rest: 0.5,
      feedback: detent,
      taper: "Linear",
      orientation: "Horizontal",
      length,
    },
    onEmit: ({ value }) => Message.Crossfade({ value }),
  });
}

function discoDeck(h: View, side: DjSide, deck: DjDeckProps) {
  return h.div
    .class("disco-deck")
    .attr("data-side", side)
    .children(
      h.span.class("disco-play").children(
        PushButton(h, {
          key: "disco-play-" + side,
          props: {
            label: (deck.playing ? "Pause" : "Play") + " deck " + side,
            legend: side,
            icon: deck.playing ? "pause" : "play",
            shape: "Key",
            ring: "var(--dj-side)",
            ink: "var(--dj-side)",
            lit: deck.playing,
            disabled: !deck.track,
          },
          onEmit: onPress(Message.Play({ side })),
        }),
      ),
      h.div
        .class("disco-track")
        .children(
          h.strong(deck.track.replace(/\.[^.]+$/, "") || deck.track || "No track loaded"),
          h.small(
            (deck.bpm > 0 ? deck.bpm.toFixed(1) + " BPM" : "— BPM") + " · " + clock(deck.position),
          ),
        ),
    );
}
function discoOverlay(h: View, desk: DjDeskProps) {
  const shown = desk.disco === "shown";
  const percentB = Math.round(100 * desk.crossfader);
  return h.div.class("disco-overlay").children(
    h.div.class("disco-bar").children(
      h.div
        .class("disco-brand")
        .children(h.img.attr("src", wordmark).attr("alt", brandName), h.span("Disco mode")),
      h.span.class("disco-back").children(
        PushButton(h, {
          key: "disco-back",
          props: {
            label: "DJ desk",
            legend: "DJ DESK",
            shape: "Key",
            ring: "#f2f4f8",
            ink: discoInk,
            lit: false,
          },
          onEmit: onPress(Message.ExitDisco()),
        }),
      ),
      h.span.id("disco-toggle").children(
        PushButton(h, {
          key: "disco-toggle",
          props: {
            label: shown ? "Hide controls" : "Show controls",
            legend: shown ? "HIDE CONTROLS" : "SHOW CONTROLS",
            shape: "Key",
            ring: "#f2f4f8",
            ink: discoInk,
            lit: shown,
            discloses: { panel: "disco-dock", open: shown },
            hint: "Toggle controls (H)",
            shortcut: "H",
          },
          onEmit: onPress(Message.ToggleDiscoControls()),
        }),
      ),
    ),
    h.section
      .id("disco-dock")
      .attr("aria-label", "Disco controls")
      .children(
        discoDeck(h, "A", desk.A),
        h.div
          .class("disco-mix")
          .children(
            h.div
              .class("disco-balance")
              .children(h.span("Crossfader"), h.span(100 - percentB + " / " + percentB)),
            h.div
              .class("dj-cross-row")
              .children(
                h.b.attr("data-side", "A").children("A"),
                crossfader(h, desk.crossfader, 126, "disco-crossfader"),
                h.b.attr("data-side", "B").children("B"),
              ),
          ),
        discoDeck(h, "B", desk.B),
      ),
  );
}
function program(h: View, desk: DjDeskProps) {
  return h.section
    .class("dj-program dj-card")
    .attr("aria-label", "Program output")
    .children(
      h.div.class("dj-heading").children(
        h.h2.children(Legend(h, "Program", { size: "Large", tone: "Ink" })),
        h.span
          .id("disco-enter")
          .class("dj-screen-key")
          .children(
            PushButton(h, {
              key: "disco-enter",
              props: {
                label: "Disco mode",
                legend: "",
                icon: "disco",
                shape: "Key",
                ink: deskInk,
                ring: "var(--dj-live, #a4d89e)",
                lit: false,
                hint: "Disco mode",
              },
              onEmit: onRelease(Message.EnterDisco()),
            }),
          ),
        h.span.class("dj-screen-key").children(
          PushButton(h, {
            key: "fullscreen",
            props: {
              label: "Fullscreen program",
              legend: "",
              icon: "screen",
              shape: "Key",
              ink: deskInk,
              ring: "var(--dj-live, #a4d89e)",
              lit: false,
              hint: "Fullscreen program",
            },
            onEmit: onRelease(Message.Fullscreen()),
          }),
        ),
      ),
      h.div.id("dj-program-slot").children(),
      // The screen's glass: over the picture where it sits in the desk, not when it fills
      // the room. It strikes as the desk comes up.
      desk.disco === "off" && h.span.class("dj-glass").children(Pane(h, { lit: true })),
      desk.disco !== "off" && discoOverlay(h, desk),
    );
}

function transport(
  h: View,
  side: DjSide,
  deck: DjDeckProps,
  clear: boolean,
  cueOutput: boolean,
  platter: Platter,
  desk: Pick<DjDeskProps, "layout" | "unit" | "A" | "B">,
) {
  const look = platters[platter];
  const loaded = Boolean(deck.track);
  const disabled = loaded ? undefined : "";
  const lit = cueOutput && deck.pfl;
  const other = side === "A" ? "B" : "A";
  // The tempo this deck plays at with its fader at rest, against the other as it plays now.
  const rest = deck.bpm / (1 + deck.pitch / 100);
  const beyond = rest > 0 && desk[other].bpm > 0 && matchPitch(rest, desk[other].bpm) === undefined;
  // The deck's two big round buttons: Cue, and Play that breathes while it waits. On a
  // wide or a low desk they lead the row at the card's foot. An upright desk's row is too
  // short for a key a finger can find, so there they stand by the platter's lower left,
  // where a disc player has them.
  const upright = desk.layout === "Tall" || desk.layout === "Square";
  const rounds = h.div.class("dj-rounds").children(
    h.span.class("dj-round").children(
      PushButton(h, {
        key: "cue-" + side,
        props: {
          label: "Cue deck " + side,
          legend: "CUE",
          ring: "#ff8a3d",
          lit: false,
          disabled: !loaded,
        },
        onEmit: onPress(Message.Cue({ side })),
      }),
    ),
    h.span.class("dj-round").children(
      PushButton(h, {
        key: "play-" + side,
        props: {
          label: (deck.playing ? "Pause" : "Play") + " deck " + side,
          legend: deck.playing ? "PAUSE" : "PLAY",
          icon: deck.playing ? "pause" : "play",
          ring: playing,
          lit: deck.playing,
          pulse: loaded && !deck.playing,
          disabled: !loaded,
        },
        onEmit: onPress(Message.Play({ side })),
      }),
    ),
  );
  return h.section
    .class("dj-transport dj-card")
    .attr("data-side", side)
    .attr("aria-label", "Deck " + side + " transport")
    .children(
      h.div
        .class("dj-heading")
        .children(
          badge(h, side),
          h.h2.children(Legend(h, "Transport", { size: "Large", tone: "Ink" })),
        ),
      h.div.class("dj-deck-tools").children(
        h.div
          .class("dj-jog")
          .attr("inert", disabled)
          .children(
            JogWheel(h, {
              key: "jog-" + side,
              props: {
                label: "Deck " + side + " jog",
                valueText: clock(deck.position, true),
                ring: look.ring,
                surface: look.surface,
                lit: deck.playing,
                ...(look.follows ? { turns: deck.position / secondsPerTurn } : {}),
                // An empty deck's arm stays parked off the record.
                ...(look.arm
                  ? {
                      arm: {
                        ...(loaded && deck.duration > 0
                          ? { progress: deck.position / deck.duration }
                          : {}),
                        lamp: deck.playing,
                      },
                    }
                  : {}),
              },
              onEmit: {
                Turned: ({ turns }) => Message.Scrub({ side, seconds: turns * secondsPerTurn }),
                Held: ({ held }) => Message.Hold({ side, held }),
              },
            }),
          ),
        upright && rounds,
        h.div.class("dj-tempo").children(
          Fader(h, {
            key: "pitch-" + side,
            props: {
              label: "Deck " + side + " tempo",
              valueText: signed(deck.pitch, 2) + "%",
              min: -8,
              max: 8,
              value: deck.pitch,
              rest: 0,
              feedback: detent,
              taper: "Linear",
              orientation: "Vertical",
              length: faderLength(desk, "tempo"),
              ...scaleOn(desk, { figures: tempoFigures, figureSide: "After" as const }),
            },
            onEmit: ({ value }) => Message.Adjust({ side, control: "pitch", value }),
          }),
          Legend(h, "Tempo"),
          h.div
            .class("dj-nudges")
            .attr("inert", disabled)
            .children(
              [-0.02, 0.02].map((bend) =>
                PushButton(h, {
                  key: side + bend,
                  props: {
                    label: "Nudge deck " + side + (bend < 0 ? " slower" : " faster"),
                    legend: bend < 0 ? "−" : "+",
                    ring: "var(--dj-nudge, #79c4e3)",
                    lit: false,
                  },
                  onEmit: {
                    Pressed: () => Message.Nudge({ side, bend }),
                    Released: () => Message.Nudge({ side, bend: 0 }),
                  },
                }),
              ),
            ),
        ),
        h.div.class("dj-cues").children(
          h.div.class("dj-pad-heading").children(
            Legend(h, "Hot cues", { tone: "Ink" }),
            // Lit while armed: the next pad struck is cleared, and a second press stands down.
            h.span.class("dj-clear").children(
              PushButton(h, {
                key: "clear-" + side,
                props: {
                  label: "Clear a hot cue on deck " + side,
                  legend: "CLEAR",
                  shape: "Key",
                  ink: deskInk,
                  ring: "#ff6265",
                  lit: clear,
                  on: clear,
                  disabled: !loaded,
                },
                onEmit: onPress(Message.ArmClear({ side })),
              }),
            ),
          ),
          h.div
            .class("dj-pads")
            .attr("inert", disabled)
            .children(
              padColors.map((color, index) => {
                const position = deck.cues[index];
                const set = position != null;
                return h.div
                  .class("dj-pad")
                  .attr("data-set", set ? "" : undefined)
                  .key(String(index))
                  .children(
                    Pad(h, {
                      key: side + index,
                      props: {
                        label: "Deck " + side + " hot cue " + (index + 1),
                        status: set ? clock(position, true) : "empty",
                        color,
                        lit: set,
                      },
                      onEmit: {
                        Struck: () =>
                          clear
                            ? Message.ClearCue({ side, index })
                            : Message.HotCue({ side, index }),
                        Held: () => undefined,
                        Released: () => undefined,
                      },
                    }),
                    h.span.attr("aria-hidden", "true").children(String(index + 1)),
                  );
              }),
            ),
          // Under the pads: the headphone cue, then the beat grid's two controls.
          h.div.class("dj-pad-row").children(
            h.span.class("dj-pfl").children(
              PushButton(h, {
                key: "pfl-" + side,
                props: {
                  label: "Headphone cue deck " + side,
                  // Pre-fader listen: the transport's CUE is the other thing a DJ calls a cue.
                  legend: "PFL",
                  icon: "headphones",
                  shape: "Key",
                  ink: deskInk,
                  ring: "#f4cc56",
                  lit,
                  on: lit,
                  disabled: !cueOutput,
                  hint: cueOutput
                    ? "Pre-fader headphone cue"
                    : "Requires a separate headphone output",
                },
                onEmit: onPress(Message.Pfl({ side })),
              }),
            ),
            // Bar 1 is at the playhead: the grid's bars and phrases are counted from the
            // beat there. Lit once it has been set by hand.
            h.span
              .class("dj-downbeat")
              .attr("title", "Count bars and phrases from the beat at the playhead")
              .children(
                PushButton(h, {
                  key: "downbeat-" + side,
                  props: {
                    label: "Set bar 1 at the playhead on deck " + side,
                    legend: "BAR 1",
                    shape: "Key",
                    ink: deskInk,
                    ring: "var(--dj-side)",
                    lit: deck.downbeat !== null,
                    disabled: deck.bpm <= 0,
                  },
                  onEmit: onPress(Message.Downbeat({ side })),
                }),
              ),
            // How the beat that was found is counted: the displayed tempo and the grid's
            // bars follow it, and playback speed does not.
            deck.bpm > 0 &&
              h.span
                .class("dj-count")
                .attr("title", "Correct the displayed BPM without changing playback speed")
                .children(
                  Toggle(h, {
                    key: "count-" + side,
                    props: {
                      label: "Beat count for deck " + side,
                      options: beatCounts.map((entry) => entry.legend),
                      value: countLegend(deck.beatCount),
                      feedback: detent,
                      orientation: "Horizontal",
                    },
                    onEmit: ({ value }) =>
                      Message.BeatCount({
                        side,
                        count: beatCounts.find((entry) => entry.legend === value)?.count ?? 1,
                      }),
                  }),
                ),
          ),
        ),
      ),
      h.div.class("dj-transport-actions").children(
        !upright && rounds,
        h.span.class("dj-match").children(
          PushButton(h, {
            key: "match-" + side,
            props: {
              label: "Match deck " + side + " BPM to deck " + other,
              legend: "MATCH " + other,
              shape: "Key",
              ink: deskInk,
              ring: "#79c4e3",
              lit: false,
              // A match the tempo fader cannot make is not offered, and the key says why.
              disabled: beyond,
              hint: beyond
                ? "Deck " + other + " is more than 8% away, at half and double time too"
                : "Set this deck’s tempo to deck " + other + " once",
            },
            onEmit: onPress(Message.MatchBpm({ side })),
          }),
        ),
        // Two decks abreast on a tall desk leave no room for the longer legend.
        discSlot(h, side, deck, desk.layout === "Tall" ? "LOAD" : "LOAD TRACK"),
      ),
    );
}

// The filter row's caption is a switch for what both its knobs add as they turn. A tap
// throws it to the next colour.
function colourChoice(h: View, colour: DjDeskProps["colour"]) {
  return h.div.class("dj-colour").children(
    Toggle(h, {
      key: "colour",
      props: {
        label: "Filter knob effect",
        options: colours,
        value: colour,
        feedback: detent,
        orientation: "Vertical",
      },
      onEmit: ({ value }) =>
        Message.Colour({ colour: colours.find((name) => name === value) ?? "Filter" }),
    }),
  );
}

// Four lamps, one for each beat of the bar, in the deck's colour: the one the playhead is
// in is lit, whether the deck plays or is held.
function beatLamps(h: View, side: DjSide, deck: DjDeckProps) {
  const grid = deckGrid(deck.beatSpans, deck.duration, deck.beatCount, deck.downbeat);
  const beat =
    deck.duration > 0 ? barBeat(grid.beats, deck.position / deck.duration, grid.downbeat) : null;
  return h.div
    .class("dj-beats")
    .key("beats-" + side)
    .attr("data-side", side)
    .attr("role", "img")
    .attr(
      "aria-label",
      "Deck " + side + (beat === null ? " beat, none" : " beat " + (beat + 1) + " of " + barBeats),
    )
    .children(
      Array.from({ length: barBeats }, (_, index) =>
        h.span.key(String(index)).children(Led(h, { on: beat === index, color: "var(--dj-side)" })),
      ),
    );
}

function mixer(h: View, desk: DjDeskProps) {
  // The wide desk has the room for a meter beside each channel's fader, as tall as its
  // travel, and for the master's scale: what a channel sends on, and how near full scale.
  const wide = desk.layout === "Wide";
  // The low desk's mixer is too narrow for the filter's switch between its two knobs: each
  // knob stands at the foot of its own channel's strip, and the switch has the row.
  const low = desk.layout === "Low";
  const channelMeter = (side: DjSide) =>
    h.div
      .class("dj-channel-meter")
      .key("meter")
      .children(
        Meter(h, {
          label: "Deck " + side + " level meter",
          level: desk[`channel${side}`] ?? 0,
          peak: desk[`channel${side}Peak`],
          over: desk[`channel${side}Over`],
          segments: 16,
          orientation: "Vertical",
        }),
      );
  const level = (side: DjSide) =>
    h.div
      .class("dj-level")
      .attr("data-side", side)
      .children(
        h.strong(side),
        wide && channelMeter(side),
        Fader(h, {
          key: "level-" + side,
          props: {
            label: "Deck " + side + " level",
            valueText: percent(desk[side].level),
            min: 0,
            max: 1,
            rest: 1,
            feedback: detent,
            value: desk[side].level,
            taper: "Linear",
            orientation: "Vertical",
            length: faderLength(desk, "level"),
            // Printed on the side away from the meter, which reads on a scale of its own.
            ...scaleOn(desk, {
              figures: levelDecibels,
              figureSide: side === "A" ? ("After" as const) : ("Before" as const),
            }),
          },
          onEmit: ({ value }) => Message.Adjust({ side, control: "level", value }),
        }),
        // On the low desk the strip's foot holds the channel's filter knob, and the fader,
        // under its deck's letter, goes without its legend to leave the knob the room.
        low ? dial(side, filterDial) : Legend(h, "Level"),
      );
  const dial = (side: DjSide, spec: (typeof dials)[number]) => {
    const value = desk[side][spec.control];
    const sweep = (value < 0 ? "low pass " : "high pass ") + percent(Math.abs(value));
    const formatted =
      spec.control !== "filter"
        ? signed(value) + " dB"
        : value === 0
          ? "Off"
          : desk.colour === "Filter"
            ? sweep[0]!.toUpperCase() + sweep.slice(1)
            : desk.colour + " · " + sweep;
    return h.div
      .class("dj-knob")
      .attr("data-side", side)
      .attr(materialAttribute, spec.control === "filter" ? "Signal" : "Matte")
      .children(
        Knob(h, {
          key: side + spec.control,
          props: {
            label: "Deck " + side + " " + spec.caption.toLowerCase(),
            valueText: formatted,
            min: spec.min,
            max: spec.max,
            rest: 0,
            feedback: detent,
            taper: "Linear",
            value,
          },
          onEmit: ({ value }) => Message.Adjust({ side, control: spec.control, value }),
        }),
      );
  };
  return h.section
    .class("dj-mixer dj-card")
    .attr("aria-label", "Mixer")
    .children(
      h.div.class("dj-heading").children(
        h.h2.children(Legend(h, "Mixer", { size: "Large", tone: "Ink" })),
        // Each deck's beat of the bar, one row over the other: in step, the same lamp of
        // each row is lit. The narrower desks hide this heading, and carry each deck's
        // lamps under its waveform.
        wide &&
          h.div
            .class("dj-phase")
            .children(
              Legend(h, "Beat"),
              h.div
                .class("dj-phase-rows")
                .children(beatLamps(h, "A", desk.A), beatLamps(h, "B", desk.B)),
            ),
      ),
      // Marked where the faders print their figures, which need room beside them.
      h.div
        .class("dj-mix-strips")
        .attr("data-figures", "figures" in scaleOn(desk, { figures: true }) ? "" : undefined)
        .children(
          level("A"),
          h.div.class("dj-dials").children(
            dials.map((spec) =>
              h.div
                .class("dj-dial-row")
                .key(spec.control)
                .attr("data-alone", low && spec.control === "filter" ? "" : undefined)
                .children(
                  !(low && spec.control === "filter") && dial("A", spec),
                  spec.control === "filter"
                    ? colourChoice(h, desk.colour)
                    : Legend(h, spec.caption),
                  !(low && spec.control === "filter") && dial("B", spec),
                ),
            ),
          ),
          level("B"),
        ),
      h.div.class("dj-cross").children(
        h.div
          .class("dj-cross-row")
          .children(
            h.b.attr("data-side", "A").children("A"),
            crossfader(h, desk.crossfader, faderLength(desk, "crossfader")),
            h.b.attr("data-side", "B").children("B"),
          ),
        h.div.class("dj-master").children(
          Legend(h, "Master"),
          h.div.class("dj-master-meters").children(
            Meter(h, {
              label: "Master left",
              level: desk.masterLeft ?? 0,
              peak: desk.masterLeftPeak,
              over: desk.masterLeftOver,
              segments: wide ? 20 : 14,
              orientation: "Horizontal",
            }),
            // Printed between the two sides, as on a mixer's output meters.
            wide && MeterScale(h, { orientation: "Horizontal" }),
            Meter(h, {
              label: "Master right",
              level: desk.masterRight ?? 0,
              peak: desk.masterRightPeak,
              over: desk.masterRightOver,
              segments: wide ? 20 : 14,
              orientation: "Horizontal",
            }),
          ),
        ),
      ),
    );
}

// The key that routes the cue to outputs 3–4, lit while it does. Where the device has
// only a stereo output the key is still there, dark, and says why it cannot be pressed.
const phones = (h: View, on: boolean, available = true) =>
  h.span.class("dj-phones").children(
    PushButton(h, {
      key: "phones",
      props: {
        label: !available
          ? "Headphone output unavailable"
          : on
            ? "Disable headphone output"
            : "Enable headphone output",
        legend: "PHONES 3–4",
        icon: "headphones",
        shape: "Key",
        ink: deskInk,
        ring: "#f4cc56",
        lit: on,
        disabled: !available,
        hint: available
          ? "Send the cue to outputs 3–4"
          : "This device has a stereo output only, so there is nowhere to send a cue",
      },
      onEmit: onPress(Message.Headphones()),
    }),
  );

function headphoneControls(h: View, desk: DjDeskProps) {
  if (!desk.cueOutput) return phones(h, false, desk.canCueOutput);
  const dial = (label: string, value: number, role: "mix" | "level") =>
    h.div.class("dj-cue-setting").children(
      h.div.class("dj-knob").children(
        Knob(h, {
          key: label,
          props: {
            label,
            value,
            valueText:
              role === "mix"
                ? "Cue " + percent(1 - value) + ", master " + percent(value)
                : percent(value),
            min: 0,
            max: 1,
            rest: role === "mix" ? 0 : 1,
            feedback: detent,
            taper: "Linear",
          },
          onEmit: ({ value }) =>
            role === "mix" ? Message.CueMix({ value }) : Message.CueLevel({ value }),
        }),
      ),
      Legend(h, label),
    );
  return h.div
    .class("dj-headphone-settings")
    .children(
      dial("Cue / master", desk.cueMix, "mix"),
      dial("Headphone level", desk.cueLevel, "level"),
      phones(h, true),
    );
}

export const DjControls = Html.component({
  name: "DjControls",
  props: Desk,
  // `kept` is false once storage has refused a choice: it then lasts this visit only.
  // `setup` is whether the setup panel is open.
  model: Schema.Struct({
    clear: Schema.NullOr(Side),
    platter: Platter,
    kept: Schema.Boolean,
    setup: Schema.Boolean,
  }),
  message: Message,
  events: Events,
}).make({
  init: ($) =>
    $.set({ clear: null, platter: "Classic", kept: true, setup: false }).run(
      RecallChoice.make({ key: platterKey }).pipe(
        Command.map((value) =>
          Message.PlatterRecalled({ platter: oneOf(Platter.literals, value, "Classic") }),
        ),
      ),
    ),
  update: ($, action) => {
    if (action._tag === "ArmClear")
      return $.set({ ...$.model, clear: $.model.clear === action.side ? null : action.side });
    if (action._tag === "ChoosePlatter")
      return $.set({ ...$.model, platter: action.platter }).run(
        KeepChoice.make({ key: platterKey, value: action.platter }).pipe(
          Command.map((kept) => Message.PlatterKept({ kept })),
        ),
      );
    if (action._tag === "PlatterKept") return $.set({ ...$.model, kept: action.kept });
    if (action._tag === "Setup") return $.set({ ...$.model, setup: !$.model.setup });
    if (action._tag === "SetupClosed") return $.set({ ...$.model, setup: false });
    if (action._tag === "PlatterRecalled") return $.set({ ...$.model, platter: action.platter });
    if (action._tag === "ClearCue") return $.set({ ...$.model, clear: null }).emit(action);
    return $.emit(action);
  },
  // Escape puts the setup panel away, from wherever the keyboard is.
  subscriptions: ({ model }) => [
    model.setup &&
      HtmlSubscription.onDocument("keydown", ({ key }) =>
        key === "Escape" ? Message.SetupClosed() : undefined,
      ),
    // So does a pointer's press anywhere outside it. The press is heard here and not taken,
    // so a control pressed with the panel open is pressed all the same. A press from the
    // keyboard has no place on the page, and Escape is the keyboard's way out.
    model.setup &&
      HtmlSubscription.onDocument("click", ({ pointerType, x, y }) =>
        pointerType === "" || onSetup(x, y) ? undefined : Message.SetupClosed(),
      ),
  ],
  view: (h, { clear: clearSide, platter, kept, setup }) =>
    h.div
      .class("dj-desk")
      .attr("data-platter", platter)
      .attr("data-layout", h.props.layout)
      .children(
        h.div
          .class("dj-monitors")
          .children(
            summary(h, "A", h.props.A, h.props),
            program(h, h.props),
            summary(h, "B", h.props.B, h.props),
          ),
        h.div
          .class("dj-console")
          .children(
            transport(h, "A", h.props.A, clearSide === "A", h.props.cueOutput, platter, h.props),
            mixer(h, h.props),
            transport(h, "B", h.props.B, clearSide === "B", h.props.cueOutput, platter, h.props),
          ),
        h.div.class("dj-routing").children(
          headphoneControls(h, h.props),
          h.div.class("dj-setup").children(
            h.span.class("dj-setup-key").children(
              PushButton(h, {
                key: "setup",
                props: {
                  label: "Desk setup",
                  legend: "SETUP",
                  shape: "Key",
                  ink: deskInk,
                  ring: "#f4cc56",
                  lit: setup,
                  discloses: { panel: setupPanel, open: setup },
                },
                onEmit: onPress(Message.Setup()),
              }),
            ),
            // What is set once and left: it stays out of the way of the mix until asked for.
            h.div
              .id(setupPanel)
              .class("dj-setup-panel")
              .attrs({ role: "group", "aria-label": "Desk setup", hidden: setup ? undefined : "" })
              .children(
                Legend(h, "Platters"),
                h.div.class("dj-platter-switch").children(
                  Toggle(h, {
                    key: "platter",
                    props: {
                      label: "Platter style",
                      options: Platter.literals,
                      value: platter,
                      feedback: detent,
                      orientation: "Horizontal",
                    },
                    onEmit: ({ value }) =>
                      Message.ChoosePlatter({
                        platter: Platter.literals.find((name) => name === value) ?? "Classic",
                      }),
                  }),
                ),
                kept
                  ? null
                  : h.span
                      .class("dj-platter-unkept")
                      .children(Legend(h, "This visit only", { size: "Small" })),
              ),
          ),
        ),
      ),
});
