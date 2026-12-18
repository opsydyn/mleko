import { Effect } from "effect";
import { TrackFailure } from "@mleko/audio";
import { analyseInWorker } from "./audio-workers";

/** A track's tempo, beat grid and waveform, found off the page from its first channel. */
export const analyseTrack = (audio: Pick<AudioBuffer, "getChannelData" | "sampleRate">) =>
  analyseInWorker(audio.getChannelData(0).slice(), audio.sampleRate).pipe(
    // The worker's own failures are its transport's: it could not be started or reached.
    Effect.mapError(() => new TrackFailure({ message: "The track analyser could not start" })),
  );
