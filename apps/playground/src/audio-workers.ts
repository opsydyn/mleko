import { BrowserWorker } from "@effect/platform-browser";
import { Effect, Exit, Fiber, Layer, Scope, Stream } from "effect";
import { RpcClient } from "effect/rpc";
import { type arrivingFrames, decodedPieces } from "@mleko/audio";
import { AnalysisRpcs, DecodeRpcs } from "./audio-rpc";

// The page's side of its audio workers (docs/adr/0034-audio-work-off-the-page.md): each
// worker is made for a scope, spoken to by Effect's typed RPC, and terminated when the
// scope closes. Closing the protocol asks the worker to close itself, which an idle one
// does. A busy one, such as an analysis a newer load has interrupted, reads that only once
// its work is done, so the scope that makes the worker also terminates it.

/**
 * The RPC protocol over one worker the page has already made, taking up to `calls` calls
 * of it at once. Effect's pool takes one at a time unless told otherwise.
 */
const protocolOver = (worker: Worker, calls: number) =>
  RpcClient.layerProtocolWorker({ size: 1, concurrency: calls }).pipe(
    Layer.provide(BrowserWorker.layer(() => worker)),
  );

/** A dedicated worker from `make`, for one scope, as the RPC protocol's only worker. */
const workerFor = (make: () => Worker, calls = 1) =>
  Layer.unwrap(
    Effect.acquireRelease(Effect.sync(make), (made) => Effect.sync(() => made.terminate())).pipe(
      Effect.map((worker) => protocolOver(worker, calls)),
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

type Frame = ReturnType<ReturnType<typeof arrivingFrames>["push"]>["frames"][number];

const decodeWorker = () =>
  new Worker(new URL("./audio-decode-worker.ts", import.meta.url), { type: "module" });

/**
 * A decoding worker, started and connected in `scope`, ready for a track. The pieces'
 * stream runs for the whole track, while each batch of frames, and then the end, is a
 * call of its own beside it, one at a time: two calls at once.
 */
const connectIn = (scope: Scope.Scope) =>
  Effect.gen(function* () {
    const context = yield* Layer.buildWithScope(workerFor(decodeWorker, 2), scope);
    const client = yield* RpcClient.make(DecodeRpcs).pipe(
      Effect.provideContext(context),
      Scope.provide(scope),
    );
    // Connected once the worker has answered: one that cannot start fails here.
    yield* client.Ready();
    return client;
  });

/**
 * A decoding worker, connected, with the scope that ends it. The scope outlives this
 * effect: it is the track's to close, once its pieces end. Where the worker cannot be
 * connected, it is closed here.
 */
const connectDecoder = Effect.acquireUseRelease(
  Scope.make(),
  (scope) => Effect.map(connectIn(scope), (client) => ({ client, scope })),
  (scope, exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void),
);

type Decoder = Effect.Success<typeof connectDecoder>;

// A worker starts by saying it is ready, and a page that is not yet listening misses it.
// So it is no use to make a worker ahead: its connection is made ahead with it. One is
// kept ready, and taking it starts the next.
let spare: Fiber.Fiber<Decoder, Effect.Error<typeof connectDecoder>> | undefined;

/**
 * Starts a decoding worker and its connection, so the next track that streams finds one
 * ready and starts as soon as if it were decoded on the page. Does nothing where one is
 * already ready or on its way.
 */
export const prepareDecoder = Effect.suspend(() =>
  spare === undefined
    ? Effect.forkDetach(connectDecoder).pipe(
        Effect.tap((fiber) => Effect.sync(() => void (spare = fiber))),
        Effect.asVoid,
      )
    : Effect.void,
);

/** The decoder that is ready, or one made now; and the next, started behind it. */
const takeDecoder = Effect.suspend(() => {
  const ready = spare;
  spare = undefined;
  return (ready === undefined ? connectDecoder : Fiber.join(ready)).pipe(
    Effect.tap(() => prepareDecoder),
  );
});

/** A track's pieces from a connected decoder, fed its frames as they come. */
const piecesFrom = <E>(
  { client, scope }: Decoder,
  track: Parameters<typeof decodedPieces>[0],
  frames: Stream.Stream<Frame, E>,
) => {
  const feed = frames.pipe(
    Stream.runForEachArray((batch) => client.Frames({ frames: batch })),
    Effect.andThen(client.End()),
  );
  return client.Decode({ track }).pipe(
    Stream.map(({ left, right }) => ({ left, right: right ?? left })),
    Stream.merge(Stream.drain(Stream.fromEffect(feed))),
    Stream.ensuring(Scope.close(scope, Exit.void)),
  );
};

/** Without a worker, a track is decoded on the page, as it was before, and the log says why. */
const onThePage =
  <E>(track: Parameters<typeof decodedPieces>[0], frames: Stream.Stream<Frame, E>) =>
  (failure: { readonly _tag: string }) =>
    Effect.logWarning("Decoding on the page: no decoding worker").pipe(
      Effect.annotateLogs({ failure: failure._tag }),
      Effect.map(() => decodedPieces(track, frames)),
    );

/**
 * A track's pieces at the deck's rate, decoded as its `frames` arrive by a worker of its
 * own, ended with the stream (docs/adr/0034-audio-work-off-the-page.md, step 2). The
 * frames are fed to the worker a batch at a time as they come, each batch's bytes moved,
 * not copied, and a failure of the frames fails the pieces. Where no worker can be had,
 * the track is decoded on the page, as before.
 */
export const decodeInWorker = <E>(
  track: Parameters<typeof decodedPieces>[0],
  frames: Stream.Stream<Frame, E>,
) =>
  Stream.unwrap(
    takeDecoder.pipe(
      Effect.map((decoder) => piecesFrom(decoder, track, frames)),
      Effect.catch(onThePage(track, frames)),
    ),
  );
