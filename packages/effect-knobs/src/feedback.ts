import { Command } from "@effect/ui";
import { Boolean as Bool, Effect } from "effect";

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

/** The Command a control runs when it lands on its detent with feedback on. */
export const Tick = Command.make("effect-knobs/Tick", { args: {} }, () => Effect.sync(tick));
/** `Tick`, issued and silenced: it has nothing to report back. */
export const ticked = () => Tick.make({}).pipe(Command.asNoop);
