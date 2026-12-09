import { Effect, Exit, Scope, Semaphore } from "effect";

// One line input for the whole page: the Player's line-in jack and the Rack's Line in
// module each hold it, and it is opened once, by whichever asks first, and let go of when
// the last lets go. An input that ends (the device is unplugged) is opened afresh by the
// next to ask; those holding it hear that it ended from the input itself.

interface Held<Input> {
  readonly input: Input;
  readonly scope: Scope.Closeable;
  users: number;
}

/**
 * Shares `open` among its holders, for as long as the scope it is made in lasts. The
 * effect it gives opens the input, or joins it if it is open, for as long as the caller's
 * scope lasts. Opening can be interrupted (a cable pulled while the browser is still
 * asking); an open that fails is not kept.
 */
export const sharedInput = <Input extends { readonly unplugged: Effect.Effect<void> }, E>(
  open: Effect.Effect<Input, E, Scope.Scope>,
) =>
  Effect.gen(function* () {
    const owner = yield* Effect.scope;
    const lock = yield* Semaphore.make(1);
    let held: Held<Input> | undefined;
    // Once an input ends, the next to ask opens it again; its holders let go as they hear.
    const forget = (entry: Held<Input>) =>
      Effect.sync(() => {
        if (held === entry) held = undefined;
      });
    // Opened on a scope of its own, which the last holder closes, or the owner does.
    const opened = Effect.fn("Line.open")(function* () {
      const scope = yield* Scope.fork(owner);
      const input = yield* Scope.provide(open, scope).pipe(
        Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
      );
      const entry: Held<Input> = { input, scope, users: 1 };
      held = entry;
      yield* Effect.forkIn(Effect.andThen(input.unplugged, forget(entry)), scope);
      return entry;
    });
    const joined = (entry: Held<Input>) =>
      Effect.sync(() => {
        entry.users += 1;
        return entry;
      });
    // The input as it is, or opened now: one caller at a time, so two never open two.
    const enter = lock.withPermits(1)(Effect.suspend(() => (held ? joined(held) : opened())));
    const leave = (entry: Held<Input>) =>
      lock.withPermits(1)(
        Effect.suspend(() => {
          entry.users -= 1;
          if (entry.users > 0) return Effect.void;
          if (held === entry) held = undefined;
          return Scope.close(entry.scope, Exit.void);
        }),
      );
    const hold: Effect.Effect<Input, E, Scope.Scope> = Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const entry = yield* restore(enter);
        yield* Effect.addFinalizer(() => leave(entry));
        return entry.input;
      }),
    );
    return hold;
  });
