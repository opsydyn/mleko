import { Effect } from "effect";
import { TrackFailure } from "@widmo/audio";
import type { TrackAnalysis } from "./track-analysis-worker";

export const analyseTrack = (audio: Pick<AudioBuffer, "getChannelData" | "sampleRate">) =>
  Effect.scoped(
    Effect.gen(function* () {
      const worker = yield* Effect.acquireRelease(
        Effect.try({
          try: () =>
            new Worker(new URL("./track-analysis-worker.ts", import.meta.url), { type: "module" }),
          catch: (cause) => new TrackFailure({ message: String(cause) }),
        }),
        (worker) => Effect.sync(() => worker.terminate()),
      );
      return yield* Effect.tryPromise({
        try: () =>
          new Promise<TrackAnalysis>((resolve, reject) => {
            worker.onmessage = ({ data }: MessageEvent<TrackAnalysis>) => resolve(data);
            // A worker whose script never arrives reports a bare event, with no message.
            worker.onerror = (event) =>
              reject(new Error(event.message || "The track analyser could not start"));
            worker.onmessageerror = () => reject(new Error("Unreadable track analysis"));
            const samples = audio.getChannelData(0).slice();
            worker.postMessage({ samples, sampleRate: audio.sampleRate }, [samples.buffer]);
          }),
        catch: (cause) =>
          new TrackFailure({ message: cause instanceof Error ? cause.message : String(cause) }),
      });
    }),
  );
