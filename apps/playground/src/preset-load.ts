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
 * `changed` hears of each change to what a port shows.
 */
export function presetLoads(changed: (side: Side) => void) {
  const shown: Record<Side, PresetLoad> = { A: PresetLoad.Idle(), B: PresetLoad.Idle() };
  // What each deck's latest load is, and how far it has got, before it shows.
  const going: Record<Side, { name: string; step: PresetStage }> = {
    A: { name: "", step: "reading" },
    B: { name: "", step: "reading" },
  };
  // Each deck's one pending change: a load about to show, or a refusal about to end.
  const timers: Record<Side, ReturnType<typeof setTimeout> | undefined> = {
    A: undefined,
    B: undefined,
  };
  const stop = (side: Side) => {
    clearTimeout(timers[side]);
    timers[side] = undefined;
  };
  const show = (side: Side, load: PresetLoad) => {
    shown[side] = load;
    changed(side);
  };
  const after = (side: Side, ms: number, load: () => PresetLoad) => {
    timers[side] = setTimeout(() => {
      timers[side] = undefined;
      show(side, load());
    }, ms);
  };
  return {
    of: (side: Side) => shown[side],
    /** The preset `name` is going into `side`'s deck and has reached `step`. */
    reach(side: Side, name: string, step: PresetStage) {
      going[side] = { name, step };
      if (shown[side]._tag === "Loading") return show(side, PresetLoad.Loading({ name, step }));
      if (shown[side]._tag === "Failed") {
        stop(side);
        show(side, PresetLoad.Idle());
      }
      if (timers[side] === undefined)
        after(side, showAfterMs, () => PresetLoad.Loading(going[side]));
    },
    /** The deck's latest load is over: the port shows its preset again. */
    done(side: Side) {
      stop(side);
      if (shown[side]._tag !== "Idle") show(side, PresetLoad.Idle());
    },
    /** The deck's latest load was refused, for `reason`. */
    fail(side: Side, reason: string) {
      stop(side);
      show(side, PresetLoad.Failed({ reason }));
      after(side, faultMs, () => PresetLoad.Idle());
    },
    dispose() {
      stop("A");
      stop("B");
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
