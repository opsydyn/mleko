import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { expect, it } from "vitest";
import { sharedInput } from "./line-share";

// One line input among its holders: opened once, closed when the last lets go.

interface Fake {
  readonly id: number;
  readonly unplugged: Effect.Effect<void>;
  readonly end: () => void;
}

// An input that counts how often it is opened and closed, and can be made to end.
const fakes = () => {
  const log: Array<string> = [];
  let opened = 0;
  const open = Effect.gen(function* () {
    const id = ++opened;
    const ended = yield* Deferred.make<void>();
    yield* Effect.acquireRelease(
      Effect.sync(() => log.push(`open ${id}`)),
      () => Effect.sync(() => log.push(`close ${id}`)),
    );
    return {
      id,
      unplugged: Deferred.await(ended),
      end: () => Deferred.doneUnsafe(ended, Effect.void),
    } satisfies Fake;
  });
  return { log, open };
};

const run = <A>(effect: Effect.Effect<A>) => Effect.runPromise(effect);
const holder = () => Effect.runSync(Scope.make());
const letGo = (scope: Scope.Closeable) => run(Scope.close(scope, Exit.void));
// The page the shared input lives on, for as long as each test.
const page = holder();

it("opens once for two holders, and closes only when both let go", async () => {
  const { log, open } = fakes();
  const hold = await run(Scope.provide(sharedInput(open), page));
  const player = holder();
  const rack = holder();
  const a = await run(Scope.provide(hold, player));
  const b = await run(Scope.provide(hold, rack));
  expect(a).toBe(b);
  expect(log).toEqual(["open 1"]);
  await letGo(player);
  expect(log).toEqual(["open 1"]);
  await letGo(rack);
  expect(log).toEqual(["open 1", "close 1"]);
  // Asked again, it opens again.
  const again = holder();
  expect((await run(Scope.provide(hold, again))).id).toBe(2);
  await letGo(again);
  expect(log).toEqual(["open 1", "close 1", "open 2", "close 2"]);
});

it("opens afresh for the next to ask once the input ends, and closes the old as its holder goes", async () => {
  const { log, open } = fakes();
  const hold = await run(Scope.provide(sharedInput(open), page));
  const first = holder();
  const ended = await run(Scope.provide(hold, first));
  ended.end();
  await run(Effect.yieldNow);
  const next = holder();
  expect((await run(Scope.provide(hold, next))).id).toBe(2);
  await letGo(first);
  expect(log).toEqual(["open 1", "open 2", "close 1"]);
  await letGo(next);
  expect(log).toEqual(["open 1", "open 2", "close 1", "close 2"]);
});

it("keeps no failed open, and asks again next time", async () => {
  let tries = 0;
  const open: Effect.Effect<{ unplugged: Effect.Effect<void>; tries: number }, "Refused"> =
    Effect.suspend(() =>
      ++tries === 1
        ? Effect.fail("Refused" as const)
        : Effect.succeed({ unplugged: Effect.never, tries }),
    );
  const hold = await run(Scope.provide(sharedInput(open), page));
  const scope = holder();
  const refused = await Effect.runPromiseExit(Effect.flip(Scope.provide(hold, scope)));
  expect(refused).toEqual(Exit.succeed("Refused"));
  expect((await Effect.runPromise(Scope.provide(hold, scope))).tries).toBe(2);
  await letGo(scope);
});

it("lets go of an input still opening when its holder is interrupted, and opens none", async () => {
  const log: Array<string> = [];
  const asking = Effect.acquireRelease(
    Effect.sync(() => log.push("asking")),
    () => Effect.sync(() => log.push("stopped asking")),
  ).pipe(Effect.andThen(Effect.never));
  const hold = await run(Scope.provide(sharedInput(asking), page));
  const fiber = Effect.runFork(Effect.scoped(hold));
  await run(Effect.yieldNow);
  expect(log).toEqual(["asking"]);
  await run(Fiber.interrupt(fiber));
  expect(log).toEqual(["asking", "stopped asking"]);
});

it("lets go of the input when the page closes, whoever still holds it", async () => {
  const { log, open } = fakes();
  const closing = holder();
  const hold = await run(Scope.provide(sharedInput(open), closing));
  await run(Scope.provide(hold, holder()));
  expect(log).toEqual(["open 1"]);
  await letGo(closing);
  expect(log).toEqual(["open 1", "close 1"]);
});
