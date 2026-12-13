import type { MilkProfile } from "./fidelity";
import { eelRandom } from "./eel-random";
import { literal } from "./expression";
import { compileEquations, registers } from "./eel";
import { maxMilkBytes } from "./milk";
const knownKeys = new Set(
  `
milkdrop_preset_version psversion psversion_warp psversion_comp frating fgammaadj fdecay fvideoechozoom fvideoechoalpha nvideoechoorientation
bmotionvectorson nwavemode badditivewaves bwavedots bwavethick bmodwavealphabyvolume bmaximizewavecolor btexwrap bdarkencenter bredbluestereo bbrighten bdarken bsolarize binvert
fwavealpha fwavescale fwavesmoothing fwaveparam fwaver fwaveg fwaveb fwavex fwavey fmodwavealphastart fmodwavealphaend fwarpscale fwarpanimspeed fwarprotspeed fzoomexponent fshader
zoom rot warp cx cy dx dy sx sy wave_r wave_g wave_b wave_x wave_y ob_size ob_r ob_g ob_b ob_a ib_size ib_r ib_g ib_b ib_a
nmotionvectorsx nmotionvectorsy mv_x mv_y mv_l mv_dx mv_dy mv_r mv_g mv_b mv_a b1n b2n b3n b1x b2x b3x b1ed
`
    .trim()
    .split(/\s+/),
);
for (let index = 0; index < 4; index++) {
  for (const k of "enabled sides additive thickoutline textured num_inst x y rad ang r g b a r2 g2 b2 a2 border_r border_g border_b border_a tex_ang tex_zoom".split(
    " ",
  ))
    knownKeys.add("shapecode_" + index + "_" + k);
  for (const k of "enabled samples sep bspectrum busedots bdrawthick badditive scaling smoothing r g b a".split(
    " ",
  ))
    knownKeys.add("wavecode_" + index + "_" + k);
}
export function legacyPreset(source: string, profile: MilkProfile = "authentic") {
  if (source.length > maxMilkBytes) throw new Error("Preset exceeds 256 KiB");
  const random = eelRandom();
  const values = registers(),
    blocks = new Map<string, Map<number, string>>();
  let header = false;
  for (const [i, raw] of source
    .replace(/^\uFEFF/, "")
    .split(/\r\n?|\n/)
    .entries()) {
    const line = raw.trim();
    if (!line || /^(?:;|#|\/\/)/.test(line)) continue;
    if (line.toLowerCase() === "[preset00]" && !header) {
      header = true;
      continue;
    }
    const entry = /^(\w+)\s*=\s*(.*)$/.exec(line) ?? /^(\w+) (.*)$/.exec(raw);
    if (!entry && header && /^\w+$/.test(line)) continue;
    if (!entry) throw new Error("Invalid preset entry at line " + (i + 1));
    const key = entry[1]!.toLowerCase(),
      value = entry[2]!;
    if (!header && !/^(?:milkdrop_preset_version|psversion(?:_warp|_comp)?)$/.test(key))
      throw new Error("Expected [preset00] at line " + (i + 1));
    const block =
      /^(per_frame_init_|per_frame_|per_pixel_|(?:warp|comp)_|(?:wave|shape)_[0-3]_(?:init|per_point|per_frame)_?)(\d{1,4})$/.exec(
        key,
      );
    if (block) {
      const name = block[1]!.replace(/_$/, ""),
        order = Number(block[2]);
      let lines = blocks.get(name);
      if (!lines) {
        lines = new Map();
        blocks.set(name, lines);
      }
      if (lines.has(order)) continue;
      lines.set(order, value.replace(/^\x60/, ""));
      continue;
    }
    if (!knownKeys.has(key))
      throw new Error("Unsupported preset entry " + key + " at line " + (i + 1));
    // projectM looks up thickOutline verbatim. A different spelling must not
    // shadow a later exact match. Keep case folding for historical replays.
    const thickness = profile === "authentic" && key.endsWith("_thickoutline");
    if (thickness && !/^shapecode_[0-3]_thickOutline$/.test(entry[1]!)) continue;
    if (Object.hasOwn(values, key)) continue;
    try {
      const token = value.split("//")[0]!.trim();
      // projectM reads each field with std::stof and holds it as a float. GetFloat returns the
      // field default when std::stof cannot read a sign alone.
      const number = key === "rot" && /^[+-]$/.test(token) ? 0 : literal(token);
      if (
        thickness ||
        key === "binvert" ||
        key === "bdarken" ||
        key === "bbrighten" ||
        key === "bsolarize"
      ) {
        // projectM reads this boolean with std::stoi and defaults to false on overflow.
        const integer = Number.parseInt(token, 10);
        values[key] = Number(integer > 0 && integer <= 2147483647);
      } else values[key] = Math.fround(number);
    } catch {
      throw new Error("Unsupported " + key + " at line " + (i + 1));
    }
  }
  if (!header) throw new Error("Missing [preset00]");
  let remainingOperations = 2_000_000;
  const numbered = (key: string) => {
    const entries = blocks.get(key);
    const lines: string[] = [];
    for (let i = 1; entries?.has(i); i++) lines.push(entries.get(i)!);
    return lines;
  };
  const text = (key: string) => numbered(key).join("\n");
  // MilkDrop 2 strips each equation line's comment and joins the lines with nothing between
  // them, so a name split across two numbered lines is one name. projectM joins them with a
  // newline and rejects the eleven originals that split a name.
  const equationText = (key: string) =>
    numbered(key)
      .map((line) => line.replace(/\/\/.*$/, ""))
      .join("");
  return {
    values,
    resetRandom: random.reset,
    text,
    equations: (key: string, repetitions = 1) => {
      try {
        const clean = equationText(key);
        const compiled = compileEquations(clean, random.next, profile);
        remainingOperations -= compiled.operations * repetitions;
        if (remainingOperations < 0)
          throw new Error("Preset exceeds the per-frame equation budget");
        const writes = new Set<string>();
        const unsupported = /^shape_\d_per_frame$/.test(key)
          ? /^(?:thickoutline|num_inst)$/
          : key.startsWith("shape_")
            ? /^(?:sides|textured|thickoutline|additive|num_inst)$/
            : key.startsWith("wave_")
              ? profile === "authentic" && /^wave_\d_per_frame$/.test(key)
                ? undefined
                : /^samples$/
              : /^(?:wave_(?:usedots|thick|additive)$|echo_(?!(?:zoom|alpha|orient|orientation)$)\w+|blur[123]_\w+)$/;
        for (const assignment of clean.split(";")) {
          const name = /^\s*(\w+)\s*=/.exec(assignment)?.[1];
          if (name) writes.add(name.toLowerCase());
          if (
            name &&
            (unsupported?.test(name.toLowerCase()) ||
              (key === "per_pixel" &&
                [
                  "wrap",
                  "wave_mode",
                  "gamma",
                  "invert",
                  "darken",
                  "brighten",
                  "solarize",
                  "echo_zoom",
                  "echo_alpha",
                  "echo_orient",
                  "echo_orientation",
                ].includes(name.toLowerCase())))
          )
            throw new Error("Unsupported animated parameter " + name);
        }
        return Object.assign(compiled, { writes });
      } catch (e) {
        throw new Error(key + ": " + String(e));
      }
    },
    properties: (prefix: string) =>
      Object.assign(
        registers(),
        Object.fromEntries(
          Object.entries(values)
            .filter(([k]) => k.startsWith(prefix))
            .map(([k, v]) => [k.slice(prefix.length), v]),
        ),
      ),
  };
}
export type LegacyPreset = ReturnType<typeof legacyPreset>;
