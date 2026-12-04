import { Data } from "effect";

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
