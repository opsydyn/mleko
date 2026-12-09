import { SlotStatus } from "@opsydyn/effect-knobs";
import { Data, Schema } from "effect";

type Side = "A" | "B";

// The steps a preset goes through before a deck plays it.
type PresetStage = "reading" | "compiling";

/** What a deck's cartridge port shows of the deck's latest preset load. */
export type PresetLoad = Data.TaggedEnum<{
  Idle: {};
  Loading: { readonly name: string; readonly step: PresetStage };
  Failed: { readonly reason: string };
}>;
export const PresetLoad = Data.taggedEnum<PresetLoad>();

/** A preset load as a component's props carry it. */
export const PresetLoadSchema = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Loading", { name: Schema.String, step: Schema.String }),
  Schema.TaggedStruct("Failed", { reason: Schema.String }),
]);

/** How long a preset has to take going in before its port shows it, so a quick one never flickers. */
export const showAfterMs = 150;
/** How long a deck's port shows a preset it refused. */
export const faultMs = 4000;

/**
 * What each deck's port shows of its latest preset load. A load shows once it has taken
 * long enough to notice; a refusal shows for a few seconds, and then the port goes back
 * to the preset the deck still plays. A new preset going in ends a refusal at once.
 * `changed` hears of each change to what a port shows. The sides are the DJ's two decks,
 * or any others, such as the Rack's three Milks.
 */
export function presetLoads<S extends string = Side>(changed: (side: S) => void) {
  const shown = new Map<S, PresetLoad>();
  // What each side's latest load is, and how far it has got, before it shows.
  const going = new Map<S, { name: string; step: PresetStage }>();
  // Each side's one pending change: a load about to show, or a refusal about to end.
  const timers = new Map<S, ReturnType<typeof setTimeout>>();
  const of = (side: S) => shown.get(side) ?? PresetLoad.Idle();
  const stop = (side: S) => {
    clearTimeout(timers.get(side));
    timers.delete(side);
  };
  const show = (side: S, load: PresetLoad) => {
    shown.set(side, load);
    changed(side);
  };
  const after = (side: S, ms: number, load: () => PresetLoad) => {
    timers.set(
      side,
      setTimeout(() => {
        timers.delete(side);
        show(side, load());
      }, ms),
    );
  };
  return {
    of,
    /** The preset `name` is going into `side`'s deck and has reached `step`. */
    reach(side: S, name: string, step: PresetStage) {
      going.set(side, { name, step });
      if (of(side)._tag === "Loading") return show(side, PresetLoad.Loading({ name, step }));
      if (of(side)._tag === "Failed") {
        stop(side);
        show(side, PresetLoad.Idle());
      }
      if (!timers.has(side))
        after(side, showAfterMs, () => PresetLoad.Loading(going.get(side) ?? { name, step }));
    },
    /** The deck's latest load is over: the port shows its preset again. */
    done(side: S) {
      stop(side);
      if (of(side)._tag !== "Idle") show(side, PresetLoad.Idle());
    },
    /** The deck's latest load was refused, for `reason`. */
    fail(side: S, reason: string) {
      stop(side);
      show(side, PresetLoad.Failed({ reason }));
      after(side, faultMs, () => PresetLoad.Idle());
    },
    dispose() {
      for (const side of [...timers.keys()]) stop(side);
    },
  };
}

/**
 * What a deck's cartridge port shows: its latest load, over the preset it still plays.
 * `title` makes a preset's file name into the name the label prints, as `preset` is.
 */
export function presetStatus(
  preset: string,
  load: typeof PresetLoadSchema.Type,
  title = (name: string) => name,
) {
  if (load._tag === "Loading")
    return SlotStatus.Reading({ step: load.step, name: title(load.name) });
  if (load._tag === "Failed")
    return SlotStatus.Failed({ reason: load.reason, ...(preset ? { held: preset } : {}) });
  return preset ? SlotStatus.Loaded({ name: preset }) : SlotStatus.Empty();
}
