import { Boolean as Bool, Effect, Match, Option, type Scope } from "effect";

// The small decisions the showcase's stages repeat, each with a name.

/** The value of an attribute that is either there or not, such as `data-pressed`. */
export const present = (on: boolean) =>
  Bool.match(on, { onTrue: () => "" as const, onFalse: () => undefined });

/** The value of an attribute that spells its state out, such as `aria-pressed`. */
export const spelled = (on: boolean) =>
  Bool.match(on, { onTrue: () => "true" as const, onFalse: () => "false" as const });

/** The sign printed before a number that can go either way: a plus, or nothing. */
export const sign = (value: number) =>
  Bool.match(value > 0, { onTrue: () => "+", onFalse: () => "" });

/** `items` with the one at `index` replaced. */
export const replaced = <A>(items: ReadonlyArray<A>, index: number, value: A) =>
  items.map((was, at) =>
    Match.value(at).pipe(
      Match.when(index, () => value),
      Match.orElse(() => was),
    ),
  );

/** Keeps a mounted component on the page for as long as the page lives. */
export const kept = <E>(mounting: Effect.Effect<unknown, E, Scope.Scope>) =>
  mounting.pipe(Effect.andThen(Effect.never), Effect.scoped, Effect.runFork);

/** Mounts into the element `selector` finds, if the page has one, and keeps it there. */
export const within = <E>(
  selector: string,
  mount: (element: HTMLElement) => Effect.Effect<unknown, E, Scope.Scope>,
) =>
  Option.map(Option.fromNullOr(document.querySelector<HTMLElement>(selector)), (element) =>
    kept(mount(element)),
  );
