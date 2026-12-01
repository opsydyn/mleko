import { Command } from "@effect/ui";
import { Effect } from "effect";

// One audio context for every control's ticks, made on the first tick. That first
// tick comes from a drag, which is the touch a browser wants before it lets a page
// make sound.
let context: AudioContext | undefined;

/** A detent's click: a very short, quiet blip, and a nudge where the device can vibrate. */
export function tick() {
  if (typeof window === "undefined") return;
  // Not every device vibrates, and those that do may refuse; neither is an error.
  try {
    navigator.vibrate?.(8);
  } catch {}
  if (typeof AudioContext === "undefined") return;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => {});
    const now = context.currentTime;
    const tone = context.createOscillator();
    const level = context.createGain();
    tone.type = "square";
    tone.frequency.value = 1900;
    // Loud for a few milliseconds and gone: a click, not a beep.
    level.gain.setValueAtTime(0.06, now);
    level.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
    tone.connect(level);
    level.connect(context.destination);
    tone.start(now);
    tone.stop(now + 0.016);
  } catch {}
}

/** The Command a control runs when it lands on its detent with feedback on. */
export const Tick = Command.make("effect-knobs/Tick", { args: {} }, () => Effect.sync(tick));
/** `Tick`, issued and silenced: it has nothing to report back. */
export const ticked = () => Tick.make({}).pipe(Command.asNoop);
