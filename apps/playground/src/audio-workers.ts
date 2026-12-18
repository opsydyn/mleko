import { BrowserWorker } from "@effect/platform-browser";
import { Effect, Layer } from "effect";
import { RpcClient } from "effect/rpc";
import { AnalysisRpcs } from "./audio-rpc";

// The page's side of its audio workers (docs/adr/0034-audio-work-off-the-page.md): each
// worker is made for a scope, spoken to by Effect's typed RPC, and terminated when the
// scope closes. Closing the protocol asks the worker to close itself, which an idle one
// does. A busy one, such as an analysis a newer load has interrupted, reads that only once
// its work is done, so the scope that makes the worker also terminates it.

/** The RPC protocol over one worker the page has already made. */
const protocolOver = (worker: Worker) =>
  RpcClient.layerProtocolWorker({ size: 1 }).pipe(Layer.provide(BrowserWorker.layer(() => worker)));

/** A dedicated worker from `make`, for one scope, as the RPC protocol's only worker. */
const workerFor = (make: () => Worker) =>
  Layer.unwrap(
    Effect.acquireRelease(Effect.sync(make), (made) => Effect.sync(() => made.terminate())).pipe(
      Effect.map(protocolOver),
    ),
  );

/**
 * One channel's tempo, beat grid and waveform, found by a worker made for this call and
 * ended with it. The samples are moved into the worker: the caller gives a copy.
 */
export const analyseInWorker = (samples: Float32Array<ArrayBuffer>, sampleRate: number) =>
  Effect.gen(function* () {
    const client = yield* RpcClient.make(AnalysisRpcs);
    return yield* client.Analyse({ samples, sampleRate });
  }).pipe(
    Effect.scoped,
    Effect.provide(
      workerFor(
        () =>
          new Worker(new URL("./track-analysis-worker.ts", import.meta.url), { type: "module" }),
      ),
    ),
  );
