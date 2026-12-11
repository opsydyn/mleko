import { Command } from "effect/ui";
import { Boolean as Bool, Effect, Match, Schema } from "effect";

import { attempt } from "./decide.ts";

// One audio context for every control's ticks, made on the first tick. That first
// tick comes from a drag, which is the touch a browser wants before it lets a page
// make sound.
let context: AudioContext | undefined;

// Loud for a few milliseconds and gone: a click, not a beep.
const click = () => {
  context ??= new AudioContext();
  const audio = context;
  // A context made before the page was touched starts suspended. Resuming one that
  // is already running does nothing.
  void audio.resume().catch(() => {});
  const now = audio.currentTime;
  const tone = audio.createOscillator();
  const level = audio.createGain();
  tone.type = "square";
  tone.frequency.value = 1900;
  level.gain.setValueAtTime(0.06, now);
  level.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
  tone.connect(level);
  level.connect(audio.destination);
  tone.start(now);
  tone.stop(now + 0.016);
};

/** A detent's click: a very short, quiet blip, and a nudge where the device can vibrate. */
export const tick = (): void =>
  Bool.match(typeof window === "undefined", {
    onTrue: () => undefined,
    onFalse: () => {
      // Not every device vibrates, and those that do may refuse; neither is an error.
      attempt(() => navigator.vibrate?.(8));
      Bool.match(typeof AudioContext === "undefined", {
        onTrue: () => undefined,
        onFalse: () => attempt(click),
      });
    },
  });

/**
 * A detent's nudge alone, with no sound: for a control on a desk whose click would be
 * heard over the music it is mixing. It does nothing where the device cannot vibrate.
 */
export const nudge = (): void =>
  Bool.match(typeof navigator === "undefined", {
    onTrue: () => undefined,
    onFalse: () => attempt(() => navigator.vibrate?.(8)),
  });

/**
 * What a control does at its detent: `true` clicks, and nudges where the device vibrates;
 * "Nudge" only nudges; `false`, or nothing, does neither.
 */
export const Feedback = Schema.Union([Schema.Boolean, Schema.Literal("Nudge")]);
export type Feedback = typeof Feedback.Type;

/** The Command a control runs when it lands on its detent with feedback on. */
export const Tick = Command.make("effect-knobs/Tick", { args: {} }, () => Effect.sync(tick));
/** `Tick`, issued and silenced: it has nothing to report back. */
export const ticked = () => Tick.make({}).pipe(Command.asNoop);
/** The Command a control runs at its detent when its feedback is the nudge alone. */
export const Nudge = Command.make("effect-knobs/Nudge", { args: {} }, () => Effect.sync(nudge));
const nudged = () => Nudge.make({}).pipe(Command.asNoop);

/** The Commands a detent runs for a control's `feedback`: its click, its nudge, or none. */
export const felt = (feedback: Feedback | undefined) =>
  Match.value(feedback).pipe(
    Match.when(true, () => [ticked()]),
    Match.when("Nudge", () => [nudged()]),
    Match.orElse(() => []),
  );
