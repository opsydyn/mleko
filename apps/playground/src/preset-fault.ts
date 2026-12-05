import { SlotStatus } from "@opsydyn/effect-knobs";

type Side = "A" | "B";

/** How long a deck's port shows a preset it refused. */
export const faultMs = 4000;

/**
 * Each deck's latest refused preset, and why, kept for a few seconds: long enough to
 * see on the port's lamp, which then goes back to the preset the deck still plays. A
 * new preset going in ends it at once. `changed` hears of each fault coming and going.
 */
export function presetFaults(changed: (side: Side) => void) {
  const faults: Record<Side, string | undefined> = { A: undefined, B: undefined };
  const timers: Record<Side, ReturnType<typeof setTimeout> | undefined> = {
    A: undefined,
    B: undefined,
  };
  const stop = (side: Side) => {
    clearTimeout(timers[side]);
    timers[side] = undefined;
  };
  return {
    of: (side: Side) => faults[side],
    fail(side: Side, reason: string) {
      stop(side);
      faults[side] = reason;
      timers[side] = setTimeout(() => {
        timers[side] = undefined;
        faults[side] = undefined;
        changed(side);
      }, faultMs);
      changed(side);
    },
    clear(side: Side) {
      if (faults[side] === undefined) return;
      stop(side);
      faults[side] = undefined;
      changed(side);
    },
    dispose() {
      stop("A");
      stop("B");
    },
  };
}

/** What a deck's cartridge port shows: a refusal over the preset it still plays. */
export function presetStatus(preset: string, fault: string | undefined) {
  if (fault !== undefined)
    return SlotStatus.Failed({ reason: fault, ...(preset ? { held: preset } : {}) });
  return preset ? SlotStatus.Loaded({ name: preset }) : SlotStatus.Empty();
}
