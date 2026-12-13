import {
  gridBeatAt,
  gridBeats,
  SleeveStatus,
  SlotStatus,
  type GridSpan,
} from "@opsydyn/effect-knobs";
import { pictureUrl, readTags, type TagFailure, type TrackTags } from "@mleko/audio";
import { Data, Effect, Schema } from "effect";

/** The steps a track goes through before a deck holds it. */
export type LoadStage = "starting audio" | "decoding" | "analysing";

/** How far a deck's latest track load has got, and how it ended. */
export type TrackLoad = Data.TaggedEnum<{
  Idle: {};
  Loading: { readonly name: string; readonly stage: LoadStage };
  Ready: { readonly name: string };
  Failed: { readonly name: string; readonly reason: string };
}>;
export const TrackLoad = Data.taggedEnum<TrackLoad>();

/** A track load as a component's props carry it. */
export const TrackLoadSchema = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Loading", { name: Schema.String, stage: Schema.String }),
  Schema.TaggedStruct("Ready", { name: Schema.String }),
  Schema.TaggedStruct("Failed", { name: Schema.String, reason: Schema.String }),
]);

/** A track's title: its file name without the extension. */
const titleOf = (track: string) => track.replace(/\.[^.]+$/, "") || track;

/**
 * What a deck's disc slot shows: the load under way or the one that failed, and
 * otherwise the track the deck holds, by its title. A failed load leaves the deck's
 * track in place, so the slot keeps it too.
 */
export function trackStatus(load: typeof TrackLoadSchema.Type, track: string) {
  if (load._tag === "Loading") return SlotStatus.Reading({ step: load.stage });
  if (load._tag === "Failed")
    return SlotStatus.Failed({
      reason: load.name + ": " + load.reason,
      ...(track ? { held: titleOf(track) } : {}),
    });
  return track ? SlotStatus.Loaded({ name: titleOf(track) }) : SlotStatus.Empty();
}

/**
 * What a track's tags say of it, as a component's props carry them: the words as they
 * were read, and the picture as an address an image can load.
 */
export const ShownTagsSchema = Schema.Struct({
  title: Schema.optionalKey(Schema.String),
  artist: Schema.optionalKey(Schema.String),
  album: Schema.optionalKey(Schema.String),
  genre: Schema.optionalKey(Schema.String),
  year: Schema.optionalKey(Schema.String),
  picture: Schema.optionalKey(Schema.String),
});
export type ShownTags = typeof ShownTagsSchema.Type;

/**
 * A track's tags made ready to show. A picture is given an address, which lasts as
 * long as the scope does: the scope is the track's, so the address goes when it does.
 */
export const showTags = ({ picture, ...words }: TrackTags) =>
  Effect.gen(function* () {
    const shown: ShownTags = picture ? { ...words, picture: yield* pictureUrl(picture) } : words;
    return shown;
  });

// A file whose tags cannot be read is still a track: it loads without them, and the
// reason is logged.
const untagged = (failure: TagFailure) =>
  Effect.logWarning("Could not read the track's tags: " + failure.message).pipe(
    Effect.map((): TrackTags => ({})),
  );
/** A file's tags, or none where they cannot be read. Reading them never fails a load. */
export const tagsOf = (file: Blob) => readTags(file).pipe(Effect.catch(untagged));

/** A track's title: what its tags call it, or its file's name. */
export const trackTitle = (track: string, tags: ShownTags) => tags.title ?? titleOf(track);

/**
 * What a deck's sleeve shows: the load under way, and otherwise the track the deck
 * holds, with whatever tags it had. A failed load leaves the deck's track in place, so
 * the sleeve keeps it; only a deck with nothing to keep shows the failure.
 */
export function sleeveStatus(load: typeof TrackLoadSchema.Type, track: string, tags: ShownTags) {
  if (load._tag === "Loading") return SleeveStatus.Reading({ name: titleOf(load.name) });
  if (track) return SleeveStatus.Tagged({ tags: { name: titleOf(track), ...tags } });
  if (load._tag === "Failed")
    return SleeveStatus.Failed({ reason: load.name + ": " + load.reason });
  return SleeveStatus.Empty();
}

/** A track's beat as it was followed through it, as a deck's props carry it. */
export const BeatSpansSchema = Schema.Array(
  Schema.Struct({ from: Schema.Number, bpm: Schema.Number, beat: Schema.Number }),
);

// A deck is drawn many times a second and its beat changes only with its track, so the
// lines are laid once for each length and count and kept for as long as the beat is.
const laid = new WeakMap<ReadonlyArray<GridSpan>, Map<string, ReadonlyArray<number>>>();
/**
 * Where a track's beats fall along its waveform, for `Waveform`'s grid. `count` is how
 * the DJ counts the beat that was found: 2 for double time, 0.5 for half.
 */
export function beatLines(spans: ReadonlyArray<GridSpan>, duration: number, count: number) {
  const kept = laid.get(spans) ?? new Map<string, ReadonlyArray<number>>();
  laid.set(spans, kept);
  const key = duration + ":" + count;
  const lines = kept.get(key) ?? gridBeats(spans, duration, count);
  kept.set(key, lines);
  return lines;
}

/**
 * A deck's grid for its waveform. `downbeat` is where in the track, in seconds, the DJ
 * set bar 1, or null where they have not: bars are then counted from the first beat.
 */
export function deckGrid(
  spans: ReadonlyArray<GridSpan>,
  duration: number,
  count: number,
  downbeat: number | null,
) {
  const beats = beatLines(spans, duration, count);
  if (downbeat === null) return { beats };
  return { beats, downbeat: gridBeatAt(beats, downbeat / duration) };
}
