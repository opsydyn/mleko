import { literal, equation, type Equation } from "./expression";
export const maxMilkBytes = 256 * 1024;
const defaults = {
  fdecay: 0.98,
  fwavealpha: 0.8,
  fwavescale: 1,
  fwavesmoothing: 0.75,
  fmodwavealphastart: 0.75,
  fmodwavealphaend: 0.95,
  badditivewaves: 0,
  bwavethick: 0,
  bmodwavealphabyvolume: 0,
  bmaximizewavecolor: 1,
  bdarkencenter: 0,
  zoom: 1,
  rot: 0,
  warp: 1,
  wave_r: 1,
  wave_g: 1,
  wave_b: 1,
  ob_size: 0.01,
  ob_r: 0,
  ob_g: 0,
  ob_b: 0,
  ob_a: 0,
  ib_size: 0.01,
  ib_r: 0.25,
  ib_g: 0.25,
  ib_b: 0.25,
  ib_a: 0,
};
const fixed = {
  nwavemode: 7,
  btexwrap: 0,
  fgammaadj: 1,
  fvideoechoalpha: 0,
  bwavedots: 0,
  bredbluestereo: 0,
  bbrighten: 0,
  bdarken: 0,
  bsolarize: 0,
  binvert: 0,
  fwaveparam: 0,
  fwarpanimspeed: 1,
  fwarpscale: 1,
  cx: 0.5,
  cy: 0.5,
  dx: 0,
  dy: 0,
  sx: 1,
  sy: 1,
  wave_x: 0.5,
  wave_y: 0.5,
};
const outputs = ["zoom", "rot", "wave_r", "wave_g", "wave_b"] as const;
type Output = (typeof outputs)[number];
export type MilkPreset = {
  readonly values: Readonly<typeof defaults>;
  readonly frame: Readonly<Record<Output, Equation>>;
};
export function parseMilk(source: string): MilkPreset {
  if (source.length > maxMilkBytes) throw new Error("Preset exceeds 256 KiB");
  let header = false;
  const values = { ...defaults },
    seen = new Set<string>();
  const assignments = new Map<number, { output: Output; evaluate: Equation }>();
  for (const [i, raw] of source
    .replace(/^\uFEFF/, "")
    .split(/\r\n?|\n/)
    .entries()) {
    const line = raw.split("//")[0]!.trim();
    if (!line || line.startsWith(";") || line.startsWith("#")) continue;
    if (!header) {
      const meta = /^(milkdrop_preset_version|psversion(?:_warp|_comp)?)\s*=\s*(\d+)$/i.exec(line);
      if (meta) {
        const key = meta[1]!.toLowerCase();
        if (seen.has(key)) throw new Error("Duplicate " + key + " at line " + (i + 1));
        seen.add(key);
        if (key !== "milkdrop_preset_version" && Number(meta[2]) > 0) {
          const feature =
            key === "psversion_comp"
              ? "composite shader"
              : key === "psversion_warp"
                ? "warp shader"
                : "custom shader";
          throw new Error(
            "Line " +
              (i + 1) +
              ": this preset requires a " +
              feature +
              " (version " +
              meta[2] +
              ")",
          );
        }
        continue;
      }
      if (line.toLowerCase() !== "[preset00]")
        throw new Error("Expected [preset00] at line " + (i + 1));
      header = true;
      continue;
    }
    const entry = /^([\w]+)\s*=\s*(.*)$/.exec(line);
    if (!entry) throw new Error("Invalid preset entry at line " + (i + 1));
    const key = entry[1]!.toLowerCase(),
      text = entry[2]!.trim();
    try {
      if (seen.has(key)) throw new Error("duplicate entry");
      seen.add(key);
      const order = /^per_frame_(\d{1,4})$/.exec(key);
      if (order) {
        const assignment = /^(\w+)\s*=\s*([^;]+);?\s*$/i.exec(text);
        const target = assignment?.[1]?.toLowerCase();
        if (!assignment || !outputs.includes(target as Output))
          throw new Error("unsupported per-frame assignment");
        if (assignments.size >= 64 || assignments.has(Number(order[1])))
          throw new Error("invalid equation count or numbering");
        assignments.set(Number(order[1]), {
          output: target as Output,
          evaluate: equation(assignment[2]!),
        });
      } else if (Object.hasOwn(fixed, key)) {
        const expected = fixed[key as keyof typeof fixed];
        if (literal(text) !== expected) throw new Error("supported value is " + expected);
      } else if (Object.hasOwn(defaults, key)) {
        const n = literal(text);
        if (key.startsWith("b") && n !== 0 && n !== 1) throw new Error("expected 0 or 1");
        if (
          Math.abs(n) > 1e6 ||
          (key === "zoom" && n <= 0) ||
          (key === "fwavesmoothing" && (n < 0 || n > 1))
        )
          throw new Error("value outside supported range");
        values[key as keyof typeof defaults] = n;
      } else if (["frating", "fvideoechozoom", "nvideoechoorientation"].includes(key)) {
        literal(text);
      } else throw new Error("unsupported preset feature");
    } catch (error) {
      throw new Error(
        "Line " +
          (i + 1) +
          " (" +
          key +
          "): " +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }
  if (!header || !seen.has("nwavemode")) throw new Error("Expected [preset00] with nWaveMode=7");
  if (!seen.has("btexwrap") || !seen.has("fgammaadj"))
    throw new Error("This renderer requires bTexWrap=0 and fGammaAdj=1");
  if (values.bmodwavealphabyvolume && values.fmodwavealphaend <= values.fmodwavealphastart)
    throw new Error("Volume alpha end must exceed start");
  const frame: Record<Output, Equation> = {
    zoom: () => values.zoom,
    rot: () => values.rot,
    wave_r: () => values.wave_r,
    wave_g: () => values.wave_g,
    wave_b: () => values.wave_b,
  };
  for (const [, a] of [...assignments].sort(([a], [b]) => a - b)) frame[a.output] = a.evaluate;
  return { values, frame };
}
