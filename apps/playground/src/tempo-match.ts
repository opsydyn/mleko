/** How the other deck's tempo is counted to reach it: as it stands, or every other beat, or twice. */
type MatchCount = 0.5 | 1 | 2;

// The tempo as counted comes first, so it is the one taken wherever it is in reach.
const counts: ReadonlyArray<MatchCount> = [1, 2, 0.5];

/**
 * The pitch, in percent, that brings a deck playing at `base` BPM onto a deck at `target`.
 * A beat counted at half or double time is the same beat, so where `target` as it stands
 * is out of the fader's reach, its half and its double are tried. Undefined where no
 * count of it is within `range` percent, or either tempo is unknown.
 */
export function matchPitch(
  base: number,
  target: number,
  range = 8,
): { readonly pitch: number; readonly counted: MatchCount } | undefined {
  if (!(base > 0 && target > 0 && Number.isFinite(base) && Number.isFinite(target)))
    return undefined;
  for (const counted of counts) {
    const pitch = 100 * ((target * counted) / base - 1);
    // Allow roundoff at the two inclusive fader endpoints.
    if (Math.abs(pitch) <= range + 1e-9)
      return { pitch: Math.max(-range, Math.min(range, pitch)), counted };
  }
  return undefined;
}
