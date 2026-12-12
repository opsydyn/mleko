// The presets every mode has to hand, as a synth's program memory: ten, the house's own
// and fixtures the renderer is checked against, chosen by how they look as each draws.
// A user's own preset is loaded the same way as any of these, through the cartridge slot.
import afterglow from "./brand/afterglow.milk?raw";
import mleko from "./brand/mleko.milk?raw";
import firstLight from "../../../verification/fixtures/first-light.milk?raw";
// The rest are fixtures named for what they check, renamed here for what they show.
import greenOrb from "../../../verification/fixtures/product-chain-order.milk?raw";
import deepBlue from "../../../verification/fixtures/textured-shape-rows.milk?raw";
import magentaCoil from "../../../verification/fixtures/sampled-compound-product.milk?raw";
import silkLines from "../../../verification/fixtures/init-clock.milk?raw";
import smoke from "../../../verification/fixtures/stored-product-offset.milk?raw";
import spokes from "../../../verification/fixtures/warp-angle.milk?raw";
import bubbles from "../../../verification/fixtures/shape-outline-lines.milk?raw";

interface Program {
  /** Shown on the display and read out with the key. */
  readonly name: string;
  /** The file name it loads as, which the mode then shows as the preset loaded. */
  readonly file: string;
  readonly text: string;
}

const program = (name: string, text: string): Program => ({ name, file: `${name}.milk`, text });

const programs: ReadonlyArray<Program> = [
  program("Afterglow", afterglow),
  program("Mleko", mleko),
  program("First Light", firstLight),
  program("Green Orb", greenOrb),
  program("Deep Blue", deepBlue),
  program("Magenta Coil", magentaCoil),
  program("Silk Lines", silkLines),
  program("Smoke", smoke),
  program("Spokes", spokes),
  program("Bubbles", bubbles),
];

export const programNames = programs.map((each) => each.name);

/** A program as a file, to load through the same path as a preset the user chose. */
export const programFile = (index: number): ReadonlyArray<File> =>
  programs[index] === undefined
    ? []
    : [new File([programs[index].text], programs[index].file, { type: "text/plain" })];

const bare = (name: string) =>
  name
    .replace(/\.milk$/i, "")
    .trim()
    .toLowerCase();

/** Which program a loaded preset is, by its name, or -1 for one from elsewhere. */
export const programIndex = (loaded: string | undefined) =>
  loaded === undefined ? -1 : programs.findIndex((each) => bare(each.file) === bare(loaded));
