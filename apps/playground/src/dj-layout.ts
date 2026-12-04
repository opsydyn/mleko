/**
 * The desk is drawn in units. Each arrangement is designed to fit this many of them, with
 * its type this many units tall.
 */
export const deskDesign = {
  Wide: { width: 160, height: 88, type: 1.6 },
  Square: { width: 120, height: 134, type: 2.2 },
  Tall: { width: 90, height: 180, type: 2.55 },
} as const;
type DeskLayout = keyof typeof deskDesign;

// The arrangements in order of preference. One is passed over only for another whose
// type would be this much larger: a mixer between its decks is worth a little reading size.
const preferred = ["Wide", "Square", "Tall"] as const;
const worthSwitching = 1.12;
const smallestUnit = 2;

const unitFor = (layout: DeskLayout, width: number, height: number) =>
  Math.min(width / deskDesign[layout].width, height / deskDesign[layout].height);

/** The arrangement that reads best in a space, and the largest unit at which all of it shows. */
export function fitDesk(width: number, height: number): { layout: DeskLayout; unit: number } {
  let layout: DeskLayout = preferred[0];
  for (const candidate of preferred) {
    const type = deskDesign[candidate].type * unitFor(candidate, width, height);
    if (type > worthSwitching * deskDesign[layout].type * unitFor(layout, width, height))
      layout = candidate;
  }
  const unit = Math.floor(unitFor(layout, width, height) * 100) / 100;
  return { layout, unit: Math.max(smallestUnit, unit) };
}
