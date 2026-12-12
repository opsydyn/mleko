import { parseMilk } from "./milk";
import type { MilkProfile } from "./fidelity";
import { programmableMilk } from "./legacy";
export function importMilk(
  text: string,
  track?: Parameters<typeof programmableMilk>[1],
  zoomTrim?: Parameters<typeof programmableMilk>[2],
  profile?: MilkProfile,
  warpRange?: Parameters<typeof programmableMilk>[4],
  referenceGrid: Parameters<typeof programmableMilk>[5] = false,
) {
  // Retain the recorded-signal path for the fixed stereo subset.
  if (!/^\s*PSVERSION(?:_COMP|_WARP)?\s*=\s*[1-9]/im.test(text)) {
    try {
      return { kind: "stereo" as const, preset: parseMilk(text) };
    } catch (error) {
      if (!/^\s*\w+\s*=/m.test(text) || /^\s*(?:comp|warp)_\d+\s*=/im.test(text)) throw error;
    }
  }
  return {
    kind: "graph" as const,
    scene: programmableMilk(text, track, zoomTrim, profile, warpRange, referenceGrid),
  };
}
