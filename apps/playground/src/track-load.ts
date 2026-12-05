import { SlotStatus } from "@opsydyn/effect-knobs";
import { Data, Schema } from "effect";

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
export const titleOf = (track: string) => track.replace(/\.[^.]+$/, "") || track;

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
