import afterglow from "./afterglow.milk?raw";
import mleko from "./mleko.milk?raw";
import type { Skin } from "./brand";

/**
 * The preset each theme opens deck A on, and that the demo plays there. Both are slow and
 * warm, so a page that opens with no music playing is calm to look at.
 */
export const housePresets = {
  Standard: { name: "Afterglow.milk", text: afterglow },
  Mleko: { name: "Mleko.milk", text: mleko },
} as const satisfies Record<Skin, { readonly name: string; readonly text: string }>;

/** A theme's own preset as a file, the way a chosen one arrives. */
export const houseFile = (skin: Skin) =>
  new File([housePresets[skin].text], housePresets[skin].name);

/** Where a deck's preset came from: a theme's own, by the theme's name, or the user's choice. */
export type PresetOrigin = Skin | "Chosen";

/**
 * Whether deck A changes to the theme's own preset when the theme becomes `skin`. `origin`
 * is where its latest preset came from, counting one still loading. A theme's own preset
 * gives way to the other's; one the user chose stays put, whatever the theme.
 */
export const takesHousePreset = (skin: Skin, origin: PresetOrigin) =>
  origin !== "Chosen" && origin !== skin;
