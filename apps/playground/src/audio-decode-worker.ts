import { BrowserWorkerRunner } from "@effect/platform-browser";
import { Cause, Effect, Layer, Queue, Stream } from "effect";
import { RpcServer } from "effect/rpc";
import { decodedPieces } from "@mleko/audio";
import { DecodeFailure, DecodeRpcs } from "./audio-rpc";

// The decoding worker (docs/adr/0034-audio-work-off-the-page.md, step 2): one track at a
// time, decoded a frame at a time by WebCodecs and resampled to the deck's rate, here,
// off the page's thread. The page feeds it the track's frames as they arrive.

type Frame = {
  readonly from: number;
  readonly to: number;
  readonly bytes: Uint8Array<ArrayBuffer>;
};

/**
 * The most frames held for the decoder: about 100 s of MP3, or 6 minutes of FLAC. Past it,
 * the page's next batch waits until the decoder has taken some, so a decoder that falls
 * behind holds back the read rather than filling memory.
 */
const waiting = 4096;

const handlers = DecodeRpcs.toLayer(
  Effect.map(Queue.bounded<Frame, Cause.Done>(waiting), (frames) =>
    DecodeRpcs.of({
      Ready: () => Effect.void,
      Decode: ({ track }) =>
        decodedPieces(track, Stream.fromQueue(frames)).pipe(
          // A mono track's two sides are one array, which can be moved only once.
          Stream.map((piece) => ({
            left: piece.left,
            right: piece.right === piece.left ? undefined : piece.right,
          })),
          Stream.mapError((failure) => new DecodeFailure({ message: failure.message })),
        ),
      Frames: ({ frames: arrived }) => Queue.offerAll(frames, arrived).pipe(Effect.asVoid),
      End: () => Queue.end(frames).pipe(Effect.asVoid),
    }),
  ),
);

RpcServer.layer(DecodeRpcs).pipe(
  Layer.provide(handlers),
  Layer.provide(RpcServer.layerProtocolWorkerRunner),
  Layer.provide(BrowserWorkerRunner.layer),
  Layer.launch,
  Effect.runFork,
);
