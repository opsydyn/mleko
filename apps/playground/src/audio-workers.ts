import { BrowserWorker } from "@effect/platform-browser";
import {
  Clock,
  type Context,
  type Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Scope,
  Stream,
} from "effect";
import { RpcClient } from "effect/rpc";
import { type arrivingFrames, decodedPieces } from "@mleko/audio";
import { AnalysisRpcs, DecodeFailure, DecodeRpcs } from "./audio-rpc";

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

/** How long a new decoding worker has to start and answer, on the slowest machine. */
const starting = "3 seconds";

/**
 * A decoding worker, started and connected in `scope`, ready for a track. The pieces'
 * stream runs for the whole track, while each batch of frames, and then the end, is a
 * call of its own beside it, one at a time: two calls at once.
 */
/** A decoding worker, started in `scope`, two calls at a time. */
const workerIn = (scope: Scope.Scope) => Layer.buildWithScope(workerFor(decodeWorker, 2), scope);

const clientIn = (scope: Scope.Scope, context: Context.Context<RpcClient.Protocol>) =>
  RpcClient.make(DecodeRpcs).pipe(Effect.provideContext(context), Scope.provide(scope));

/**
 * Whether a connected decoder answers in `within`. One that cannot start, or dies starting,
 * fails here, rather than leaving whoever waits for it waiting for ever.
 */
const answers = (within: Duration.Input) => (client: Effect.Success<ReturnType<typeof clientIn>>) =>
  client.Ready().pipe(Effect.timeout(within));

const connectIn = (scope: Scope.Scope) =>
  Effect.gen(function* () {
    const context = yield* workerIn(scope);
    const client = yield* clientIn(scope, context);
    yield* answers(starting)(client);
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

/** How long a decoder kept ready has to answer before it is taken for gone. */
const answering = "500 millis";

/**
 * The decoder kept ready, if it still answers. Its worker may have died while it waited,
 * and nothing would say so until a track depended on it; one that does not answer is ended.
 */
const stillThere = (decoder: Decoder) =>
  answers(answering)(decoder.client).pipe(
    Effect.map(() => decoder),
    Effect.onError(() => Scope.close(decoder.scope, Exit.void)),
  );

/**
 * The decoder that is ready, if it still answers, or else one made now; and the next,
 * started behind it.
 */
const takeDecoder = Effect.suspend(() => {
  const ready = spare;
  spare = undefined;
  const taken =
    ready === undefined
      ? connectDecoder
      : Fiber.join(ready).pipe(
          Effect.flatMap(stillThere),
          Effect.catch(() => connectDecoder),
        );
  return taken.pipe(Effect.tap(() => prepareDecoder));
});

/**
 * How long a worker that has been sent frames may give nothing back before it is taken for
 * gone. It decodes a batch in milliseconds; one that has died, or whose call never ends,
 * gives nothing, and nothing else would say so.
 */
const silence = 5000;

/**
 * A worker's `pieces`, while `feed` sends it frames, each batch after `sent`. Where the
 * worker gives nothing back for `silence` after frames were sent to it, the pieces fail.
 * Where its transport cannot carry a call, the call dies rather than fails; that too is
 * the worker failing the track, and is said as a failure, not left to end the load unsaid.
 * Waiting for frames that have not come is not the worker's silence.
 */
export const watched = <A, E, F>(
  pieces: Stream.Stream<A, E>,
  feed: (sent: Effect.Effect<void>) => Effect.Effect<void, F>,
) => {
  // When the oldest batch that nothing has come back for since was sent.
  let unanswered: number | undefined;
  const sent = Effect.flatMap(Clock.currentTimeMillis, (now) =>
    Effect.sync(() => void (unanswered ??= now)),
  );
  const gone = new DecodeFailure({ message: "the decoding worker stopped answering" });
  const watch = Effect.sleep("1 second").pipe(
    Effect.andThen(Clock.currentTimeMillis),
    Effect.flatMap((now) =>
      unanswered !== undefined && now - unanswered > silence ? Effect.fail(gone) : Effect.void,
    ),
    Effect.forever,
  );
  const failed = (defect: unknown) =>
    Effect.logError("The decoding worker failed", defect).pipe(
      Effect.andThen(Effect.fail(new DecodeFailure({ message: "the decoding worker failed" }))),
    );
  return pieces.pipe(
    // Noted a batch at a time: an effect for each piece takes the pieces one by one, which
    // a page slowed by its picture cannot afford.
    Stream.mapArray((arrived) => {
      unanswered = undefined;
      return arrived;
    }),
    Stream.merge(Stream.drain(Stream.fromEffect(feed(sent)))),
    Stream.mergeEffect(watch),
    Stream.catchDefect((defect) => Stream.fromEffect(failed(defect))),
  );
};

/**
 * A track's pieces from a connected decoder, fed its frames as they come, and watched: a
 * worker that falls silent or fails fails the pieces, and the track is kept as far as it
 * came, as where its bytes stop coming.
 */
const piecesFrom = <E>(
  { client, scope }: Decoder,
  track: Parameters<typeof decodedPieces>[0],
  frames: Stream.Stream<Frame, E>,
) =>
  watched(
    client
      .Decode({ track })
      .pipe(Stream.map(({ left, right }) => ({ left, right: right ?? left }))),
    (sent) =>
      frames.pipe(
        Stream.runForEachArray((batch) => Effect.andThen(sent, client.Frames({ frames: batch }))),
        Effect.andThen(client.End()),
      ),
  ).pipe(Stream.ensuring(Scope.close(scope, Exit.void)));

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
