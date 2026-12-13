import { component, stage } from "@mleko/ui-webgpu";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { createAnalysis, fillFixture } from "@mleko/audio";
import { isFrameInput } from "@mleko/webgpu";
import type { FrameInput, Stage } from "@mleko/webgpu";
import { parseMilk, type MilkPreset } from "./milk";
import { classicWaveY, feedbackGain, warpTexelOffset, type MilkProfile } from "./fidelity";
import firstLightText from "../../../verification/fixtures/first-light.milk?raw";
export { parseMilk, maxMilkBytes, type MilkPreset } from "./milk";
export { programmableMilk } from "./legacy";
export const builtIn = parseMilk(firstLightText);
import { warp, waves, borders, display } from "./shaders";

const stages = {
  warp: { target: "history", read: "previous", code: warp, vertices: 32 * 24 * 6 },
  stereo: {
    target: "history",
    read: "none",
    code: waves,
    vertices: (w: number) => 2 * (w < 720 ? 80 : 240) - 1,
    instances: 8,
    topology: "line-strip",
    alphaBlend: "match-color",
    blend: "add",
  },
  border: {
    target: "history",
    read: "none",
    code: borders,
    vertices: 3,
    blend: "over",
    alphaBlend: "match-color",
  },
  display: {
    target: "screen",
    read: "current",
    code: display,
    vertices: 4,
    topology: "triangle-strip",
  },
} as const satisfies Record<string, Stage>;
export const waveStyle = (preset: MilkPreset) => ({
  thick: !!preset.values.bwavethick,
  additive: !!preset.values.badditivewaves,
});
const stereoStyles = (blend: "add" | "over") => ({
  thick: { ...stages.stereo, blend, instances: 8 },
  thin: { ...stages.stereo, blend, instances: 2 },
});
const stereoStages = { add: stereoStyles("add"), over: stereoStyles("over") };
export const VisualScene = component({
  name: "VisualScene",
  props: Schema.Struct({
    stages: Schema.optionalKey(Schema.declare<readonly Stage[]>(Array.isArray)),
    thick: Schema.optionalKey(Schema.Boolean),
    additive: Schema.optionalKey(Schema.Boolean),
    input: Schema.optionalKey(Schema.declare<FrameInput>(isFrameInput)),
  }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => null,
  update: () => null,
  view: (h) =>
    h.props.stages
      ? h.scene
          .prop("frameInput", h.props.input)
          .children(
            ...h.props.stages.map((spec, i) => h.pass.key("program-" + i).pipe(stage(spec))),
          )
      : h.scene
          .prop("frameInput", h.props.input)
          .children(
            h.pass.key("warp").pipe(stage(stages.warp)),
            h.pass
              .key("stereo")
              .pipe(
                stage(
                  stereoStages[h.props.additive === false ? "over" : "add"][
                    h.props.thick === false ? "thin" : "thick"
                  ],
                ),
              ),
            h.pass.key("border").pipe(stage(stages.border)),
            h.pass.key("display").pipe(stage(stages.display)),
          ),
});
export const FirstLight = VisualScene;
export type Perturbation = "none" | "swap" | "freeze" | "clear" | "tint";
const clampFinite = (n: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;

export function firstLightInput(
  trace?: Float32Array,
  control: Perturbation = "none",
  sources?: {
    preset: MilkPreset;
    readPcm?: ((pcm: Float32Array) => number) | undefined;
    // A live multiplier on the preset's zoom, read every frame.
    zoomTrim?: number | undefined;
  },
  profile: MilkProfile = "authentic",
): FrameInput {
  if (trace && trace.length !== 120 * 963) throw new Error("Expected 120 stereo signal frames");
  let analysis = createAnalysis();
  const pcm = new Float32Array(1600);
  return {
    uniformFloats: 28,
    storageFloats: 960,
    reset: () => {
      analysis = createAnalysis();
    },
    fill(tick, w, h, u, out) {
      // Repeat the two-second audio fixture for the interactive demo.
      const frame = tick % 120,
        base = frame * 963;
      if (!sources?.readPcm && frame === 0 && tick > 0) analysis = createAnalysis();
      let left: ArrayLike<number>,
        right: ArrayLike<number>,
        offsetL = 0,
        offsetR = 0;
      u[0] = w;
      u[1] = h;
      u[2] = (tick + 2) / 60;
      if (trace && !sources?.readPcm) {
        u[3] = trace[base + 1]!;
        u[4] = trace[base + 2]!;
        left = right = trace;
        offsetL = base + 3;
        offsetR = base + 483;
      } else {
        if (sources?.readPcm) {
          u[2] = sources.readPcm(pcm);
        } else fillFixture(frame, pcm);
        const signal = analysis.update(pcm, sources?.readPcm ? tick : frame);
        u[3] = signal.bassAtt;
        u[4] = signal.volume;
        left = signal.left;
        right = signal.right;
      }
      if (control === "freeze") u[3] = 0;
      u[5] = control === "clear" ? 0 : 1;
      u[6] = control === "tint" && tick < 59 ? 0.1 : 1;
      const preset = sources?.preset ?? builtIn,
        v = preset.values;
      const t = u[2]!,
        bass = u[3]!;
      u[7] = clampFinite(preset.frame.zoom(t, bass) * (sources?.zoomTrim ?? 1), 0.001, 1000);
      u[8] = clampFinite(preset.frame.rot(t, bass), -1e6, 1e6);
      u[9] = v.warp;
      u[10] = feedbackGain(v.fdecay, profile);
      u[11] =
        v.fwavealpha *
        (v.bmodwavealphabyvolume
          ? clampFinite(
              (u[4]! - v.fmodwavealphastart) / (v.fmodwavealphaend - v.fmodwavealphastart),
              0,
              1,
            )
          : 1);
      const red = clampFinite(preset.frame.wave_r(t, bass), 0, 1),
        green = clampFinite(preset.frame.wave_g(t, bass), 0, 1),
        blue = clampFinite(preset.frame.wave_b(t, bass), 0, 1);
      const peak = Math.max(red, green, blue),
        div = v.bmaximizewavecolor && peak > 0.01 ? peak : 1;
      u[12] = red / div;
      u[13] = green / div;
      u[14] = blue / div;
      u[15] = v.bdarkencenter;
      u[16] = v.ob_r;
      u[17] = v.ob_g;
      u[18] = v.ob_b;
      u[19] = v.ob_a;
      u[20] = v.ib_r;
      u[21] = v.ib_g;
      u[22] = v.ib_b;
      u[23] = v.ib_a;
      u[24] = 1 - v.ob_size;
      u[25] = 1 - v.ob_size - v.ib_size;
      u[26] = warpTexelOffset(profile);
      u[27] = classicWaveY(profile);
      for (let ch = 0; ch < 2; ch++) {
        const rightChannel = (ch === 1) !== (control === "swap");
        const samples = rightChannel ? right : left,
          offset = rightChannel ? offsetR : offsetL;
        let prev = (samples[offset]! * v.fwavescale) / 128;
        out[ch * 480] = prev;
        for (let i = 1; i < 480; i++) {
          prev =
            v.fwavesmoothing * prev +
            (((1 - v.fwavesmoothing) * v.fwavescale) / 128) * samples[offset + i]!;
          out[ch * 480 + i] = prev;
        }
      }
    },
  };
}

export { importMilk } from "./import-milk";
