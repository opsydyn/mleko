import { component, stage } from "@widmo/ui-webgpu";
import { Schema } from "effect";
import { UiSchema } from "@effect/ui";
import { createAnalysis, fillFixture } from "@widmo/audio";
import type { FrameInput, Stage } from "@widmo/webgpu";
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
    blend: "add",
  },
  border: { target: "history", read: "none", code: borders, vertices: 3, blend: "over" },
  display: {
    target: "screen",
    read: "current",
    code: display,
    vertices: 4,
    topology: "triangle-strip",
  },
} as const satisfies Record<string, Stage>;
export const FirstLight = component({
  name: "FirstLight",
  model: Schema.Null,
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => null,
  update: () => null,
  view: (h) => h.scene(...Object.entries(stages).map(([key, s]) => h.pass.key(key).pipe(stage(s)))),
});
export type Perturbation = "none" | "swap" | "freeze" | "clear" | "tint";
export function firstLightInput(trace?: Float32Array, control: Perturbation = "none"): FrameInput {
  if (trace && trace.length !== 120 * 963) throw new Error("Expected 120 stereo signal frames");
  let analysis = createAnalysis();
  const pcm = new Float32Array(1600);
  return {
    storageFloats: 960,
    reset: () => {
      analysis = createAnalysis();
    },
    fill(tick, w, h, u, out) {
      // Repeat the two-second audio fixture for the interactive demo.
      const frame = tick % 120,
        base = frame * 963;
      if (frame === 0 && tick > 0) analysis = createAnalysis();
      let left: ArrayLike<number>,
        right: ArrayLike<number>,
        offsetL = 0,
        offsetR = 0;
      u[0] = w;
      u[1] = h;
      u[2] = (tick + 2) / 60;
      if (trace) {
        u[3] = trace[base + 1]!;
        u[4] = trace[base + 2]!;
        left = right = trace;
        offsetL = base + 3;
        offsetR = base + 483;
      } else {
        fillFixture(frame, pcm);
        const signal = analysis.update(pcm, frame);
        u[3] = signal.bassAtt;
        u[4] = signal.volume;
        left = signal.left;
        right = signal.right;
      }
      if (control === "freeze") u[3] = 0;
      u[5] = control === "clear" ? 0 : 1;
      u[6] = control === "tint" && tick < 59 ? 0.1 : 1;
      for (let ch = 0; ch < 2; ch++) {
        const rightChannel = (ch === 1) !== (control === "swap");
        const samples = rightChannel ? right : left,
          offset = rightChannel ? offsetR : offsetL;
        let prev = (samples[offset]! * 1.1) / 128;
        out[ch * 480] = prev;
        for (let i = 1; i < 480; i++) {
          prev = 0.75 * prev + ((0.25 * 1.1) / 128) * samples[offset + i]!;
          out[ch * 480 + i] = prev;
        }
      }
    },
  };
}
