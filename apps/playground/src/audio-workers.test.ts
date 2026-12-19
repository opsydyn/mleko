import { expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Queue, Stream } from "effect";
import { TestClock } from "effect/testing";
import { watched } from "./audio-workers";

// A decoding worker that dies, or whose call never ends, gives nothing back and nothing
// else says so. Watched, it fails the track's pieces, and the Player says the track stopped
// short (docs/adr/0034-audio-work-off-the-page.md).

/** The pieces, watched, drained in a fiber of their own: frames are sent at once. */
const running = <A, E>(pieces: Stream.Stream<A, E>, feed = (sent: Effect.Effect<void>) => sent) =>
  watched(pieces, (sent) => Effect.andThen(feed(sent), Effect.never)).pipe(
    Stream.runDrain,
    Effect.forkChild,
  );

it.effect("fails the pieces where the worker gives nothing back for 5 s after frames", () =>
  Effect.gen(function* () {
    const fiber = yield* running(Stream.never);
    yield* TestClock.adjust("5 seconds");
    expect(fiber.pollUnsafe()).toBeUndefined();
    yield* TestClock.adjust("1 second");
    const exit = yield* Fiber.await(fiber);
    expect(Exit.isFailure(exit) && String(exit.cause)).toContain(
      "the decoding worker stopped answering",
    );
  }),
);

it.effect("does not take waiting for frames that have not come for the worker's silence", () =>
  Effect.gen(function* () {
    const fiber = yield* running(Stream.never, () => Effect.void);
    yield* TestClock.adjust("1 minute");
    expect(fiber.pollUnsafe()).toBeUndefined();
    yield* Fiber.interrupt(fiber);
  }),
);

it.effect("keeps a worker that answers, however long the track goes on", () =>
  Effect.gen(function* () {
    const answers = yield* Queue.bounded<number>(64);
    const fiber = yield* running(Stream.fromQueue(answers));
    for (let second = 0; second < 30; second++) {
      yield* TestClock.adjust("4 seconds");
      yield* Queue.offer(answers, second);
      yield* Effect.yieldNow;
    }
    expect(fiber.pollUnsafe()).toBeUndefined();
    yield* Fiber.interrupt(fiber);
  }),
);

it.effect("says a call the transport could not carry as a failure, not a defect", () =>
  Effect.gen(function* () {
    const exit = yield* watched(
      Stream.die(new Error("Expected JSON value")),
      () => Effect.void,
    ).pipe(Stream.runDrain, Effect.exit);
    expect(Exit.isFailure(exit)).toBe(true);
    expect(String(Exit.isFailure(exit) && exit.cause)).toContain("the decoding worker failed");
    expect(Exit.hasDies(exit)).toBe(false);
  }),
);
