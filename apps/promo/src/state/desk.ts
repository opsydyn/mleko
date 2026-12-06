import { Match, Schema } from "effect";
import { Atom } from "effect/reactivity";
import { UiAtom } from "effect/ui";

// What the desk's islands agree on. Each island is its own Effect UI root, so anything
// two of them must both see is an atom in the page's one registry (effect-ui.client.ts).
// A knob's angle or a pad's press stays in its own component's Model.

/** The tempo knob's travel, in beats a minute, and where it rests. */
export const tempoRange = { min: 60, max: 180, rest: 124 } as const;
export const transports = ["Stop", "Run"] as const;
export const Transport = Schema.Literals(transports);
export type Transport = (typeof Transport)["Type"];
/** Beats in a bar, bars in the loop the deck plays, and steps in the bar's row. */
export const barBeats = 4;
export const loopBars = 4;
export const barSteps = 16;
const loopBeats = barBeats * loopBars;
const minuteMs = 60_000;

const within = (low: number, high: number) => (value: number) =>
  Math.min(high, Math.max(low, value));
/** A number that is not one, such as a division's, counts as `fallback`. */
const finite = (value: number, fallback: number) =>
  Match.value(Number.isFinite(value)).pipe(
    Match.when(true, () => value),
    Match.orElse(() => fallback),
  );
/** `value` wrapped into 0 up to, never reaching, `span`. */
const wrapped = (value: number, span: number) => {
  const turned = ((value % span) + span) % span;
  return Match.value(turned < span).pipe(
    Match.when(true, () => turned),
    Match.orElse(() => 0),
  );
};

/** `bpm` held to the knob's travel. */
export const heldTempo = (bpm: number) =>
  within(tempoRange.min, tempoRange.max)(finite(bpm, tempoRange.rest));
/** `mix` held to the crossfader's travel: -1 is deck A alone, 1 is deck B alone. */
export const heldMix = (mix: number) => within(-1, 1)(finite(mix, 0));

/** Where the loop is after `deltaMs` more at `bpm`, in beats. Time never runs backwards. */
export const advance = (position: number, bpm: number, deltaMs: number) =>
  wrapped(
    finite(position, 0) + (Math.max(0, finite(deltaMs, 0)) * heldTempo(bpm)) / minuteMs,
    loopBeats,
  );
/** Where the loop is after a hand has moved it by `beats`, either way. */
export const scrubbed = (position: number, beats: number) =>
  wrapped(finite(position, 0) + finite(beats, 0), loopBeats);
/** The start of bar `bar`, counted from 0, in beats. */
export const barStart = (bar: number) => wrapped(Math.floor(finite(bar, 0)) * barBeats, loopBeats);

/** Which bar of the loop `position` is in, from 0. */
export const barAt = (position: number) =>
  Math.floor(wrapped(finite(position, 0), loopBeats) / barBeats);
/** Which sixteenth of its bar `position` is on, from 0 to 15. */
export const stepAt = (position: number) =>
  Math.floor((wrapped(finite(position, 0), barBeats) / barBeats) * barSteps);
/** How far through its beat `position` is, from 0 up to 1. */
const beatPhase = (position: number) => wrapped(finite(position, 0), 1);
/** Whether the beat lamp is alight: the first quarter of every beat. */
export const onBeat = (position: number) => beatPhase(position) < 0.25;
/** How far through the loop `position` is, from 0 up to 1. */
export const progress = (position: number) => wrapped(finite(position, 0), loopBeats) / loopBeats;
/** The loop's place as a counter reads it: bar and beat, each from 1. */
export const counter = (position: number) => {
  const beats = wrapped(finite(position, 0), loopBeats);
  return {
    bar: Math.floor(beats / barBeats) + 1,
    beat: Math.floor(beats % barBeats) + 1,
  };
};

/**
 * The level a meter shows at `position`: a hit on every step that is `on`, falling away
 * until the next. There is no sound on this site, so this stands in for one.
 */
export const levelAt = (position: number, steps: ReadonlyArray<boolean>) => {
  const through = (wrapped(finite(position, 0), barBeats) / barBeats) * barSteps;
  const since = Array.from({ length: barSteps }, (_, back) => back).find(
    (back) => steps[wrapped(Math.floor(through) - back, barSteps)] === true,
  );
  return Match.value(since).pipe(
    Match.when(undefined, () => 0),
    Match.orElse((back) => Math.max(0, 1 - (back + (through % 1)) / barBeats) ** 2),
  );
};

/** How much of each deck the crossfader lets through: both in full at the centre. */
export const gains = (mix: number) => {
  const held = heldMix(mix);
  return { a: Math.min(1, 1 - held), b: Math.min(1, 1 + held) };
};
type Side = "A" | "Both" | "B";
// Past a third of the way to either end, the other deck is no longer the one heard.
const leaning = 1 / 3;
/** Which deck the crossfader favours. */
export const sideOf = (mix: number): Side =>
  Match.value(heldMix(mix)).pipe(
    Match.when(
      (held) => held < -leaning,
      () => "A" as const,
    ),
    Match.when(
      (held) => held > leaning,
      () => "B" as const,
    ),
    Match.orElse(() => "Both" as const),
  );

// The atoms stay alive between readers: an island that scrolls into view late, or is
// rebuilt, finds the desk as the others left it.
export const tempo = UiAtom.share(Atom.make<number>(tempoRange.rest).pipe(Atom.keepAlive), {
  name: "Tempo",
  schema: Schema.Number,
});
export const transport = UiAtom.share(Atom.make<Transport>("Stop").pipe(Atom.keepAlive), {
  name: "Transport",
  schema: Transport,
});
export const mix = UiAtom.share(Atom.make<number>(0).pipe(Atom.keepAlive), {
  name: "Mix",
  schema: Schema.Number,
});
/** Where the loop is, in beats. The deck moves it; everything else follows it. */
export const position = UiAtom.share(Atom.make<number>(0).pipe(Atom.keepAlive), {
  name: "Position",
  schema: Schema.Number,
});
/** A kick on every beat, and an off-beat or two: what the row plays until it is changed. */
const firstPattern: ReadonlyArray<boolean> = Array.from(
  { length: barSteps },
  (_, step) => step % 4 === 0 || step === 10 || step === 14,
);
/** The bar's sixteen steps. The pads' row sets them; the mixer's meters play them. */
export const pattern = UiAtom.share(
  Atom.make<ReadonlyArray<boolean>>(firstPattern).pipe(Atom.keepAlive),
  { name: "Pattern", schema: Schema.Array(Schema.Boolean) },
);
