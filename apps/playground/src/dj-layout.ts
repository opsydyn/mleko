/**
 * The desk is drawn in units. Each arrangement is designed to fit this many of them, with
 * its type this many units tall.
 */
export const deskDesign = {
  Wide: { width: 160, height: 88, type: 1.6 },
  Square: { width: 120, height: 134, type: 2.2 },
  Tall: { width: 90, height: 180, type: 2.55 },
  Low: { width: 200, height: 76, type: 2.4 },
} as const;
type DeskLayout = keyof typeof deskDesign;

// The full arrangements in order of preference. One is passed over only for another whose
// type would be this much larger: a mixer between its decks is worth a little reading size.
const full = ["Wide", "Square", "Tall"] as const;
export const worthSwitching = 1.12;
/** Type under this many pixels is a strain, and the low desk's folded cards are worth it. */
export const comfortableType = 9.5;
const smallestUnit = 2;

const unitFor = (layout: DeskLayout, width: number, height: number) =>
  Math.min(width / deskDesign[layout].width, height / deskDesign[layout].height);

/** The arrangement that reads best in a space, and the largest unit at which all of it shows. */
export function fitDesk(width: number, height: number): { layout: DeskLayout; unit: number } {
  const type = (layout: DeskLayout) => deskDesign[layout].type * unitFor(layout, width, height);
  let layout: DeskLayout = full[0];
  for (const candidate of full)
    if (type(candidate) > worthSwitching * type(layout)) layout = candidate;
  // The low desk is the wide one with detail folded away, so it is the last resort.
  if (type(layout) < comfortableType && type("Low") > type(layout)) layout = "Low";
  // Rounded down to a hundredth, with a hair's allowance so 5.1 is not read as 5.0999….
  const unit = Math.floor(unitFor(layout, width, height) * 100 + 1e-9) / 100;
  return { layout, unit: Math.max(smallestUnit, unit) };
}
