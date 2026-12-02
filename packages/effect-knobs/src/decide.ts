import { Boolean as Bool, Match, Option, Result } from "effect";

// The small decisions every control makes, each with a name. They are matches, not
// branches, so a control's own code reads as what it decides and never how.

/** The value of an attribute that is either there or not, such as `data-pressed`. */
export const present = (on: boolean) =>
  Bool.match(on, { onTrue: () => "" as const, onFalse: () => undefined });

/** The value of an attribute that spells its state out, such as `aria-pressed`. */
export const spelled = (on: boolean) =>
  Bool.match(on, { onTrue: () => "true" as const, onFalse: () => "false" as const });

/** What `to` makes of `value`, or nothing when there is no value to make it from. */
export const given = <A, B>(value: A | undefined, to: (value: A) => B): B | undefined =>
  Option.getOrUndefined(Option.map(Option.fromUndefinedOr(value), to));

/** `message` for the primary pointer button, and nothing for any other. */
export const primary = <M>(button: number, message: M) =>
  Match.value(button).pipe(
    Match.when(0, () => message),
    Match.orElse(() => undefined),
  );

/** `message` for the keys that press a button, Space and Enter, and nothing for others. */
export const pressing = <M>(key: string, message: M) =>
  Match.value(key).pipe(
    Match.whenOr(" ", "Enter", () => message),
    Match.orElse(() => undefined),
  );

/** 1 for on and 0 for off: where a two-position part is drawn. */
export const position = (on: boolean) => Bool.match(on, { onTrue: () => 1, onFalse: () => 0 });

/**
 * Work on the page that may be refused, where a refusal is not an error: a device
 * that will not vibrate, a pointer already gone. What it threw is dropped.
 */
export const attempt = (work: () => void): void => {
  Result.try(work);
};

/** `value`, or nothing when it is zero: what has built up since last asked, if anything. */
export const unlessZero = (value: number) =>
  Match.value(value).pipe(
    Match.when(0, () => undefined),
    Match.orElse(() => value),
  );
