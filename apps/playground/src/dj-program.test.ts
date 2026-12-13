// @vitest-environment happy-dom
import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { afterEach, vi } from "vitest";
import type { FrameInput } from "@mleko/webgpu";
import { warpVertexStart } from "../../../packages/mleko/src/legacy-gpu";
import { openDjProgram } from "./dj-program";

const layers: { ticks: number; uniforms: Float32Array; storage: Float32Array }[] = [];
vi.mock("@mleko/webgpu", async (original) => ({
  ...(await original<typeof import("@mleko/webgpu")>()),
  openGraphMixer: () =>
    Effect.succeed({
      // Observe the real fixed/programmable frame inputs at the upload boundary.
      openLayer: (input: FrameInput) =>
        Effect.sync(() => {
          const state = {
            ticks: 0,
            uniforms: new Float32Array(input.uniformFloats ?? 16),
            storage: new Float32Array(input.storageFloats),
          };
          layers.push(state);
          return {
            prepare: async () => {},
            reconcile: () => {},
            output: () => state,
            step: () => input.fill(state.ticks++, 100, 100, state.uniforms, state.storage),
            reset: () => {
              state.ticks = 0;
              input.reset();
            },
          };
        }),
      validateCandidate: Effect.sync,
      snapshot: () => ({ view: {}, dispose: () => {} }),
      present: () => {},
      fail: (cause: unknown) => {
        throw cause;
      },
      failure: Effect.never,
    }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  layers.length = 0;
});

it.effect("Player steps and resets A without advancing B and resumes just one RAF", () =>
  Effect.gen(function* () {
    const callbacks = new Map<number, FrameRequestCallback>();
    let id = 0;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      callbacks.set(++id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => callbacks.delete(id));
    function next(now: number) {
      const [id, callback] = [...callbacks][0]!;
      callbacks.delete(id);
      callback(now);
    }
    const read = (pcm: Float32Array) => {
      pcm.fill(0);
      return 0;
    };
    let zoom = 1;
    const canvas = document.createElement("canvas");
    Object.defineProperties(canvas, { clientWidth: { value: 100 }, clientHeight: { value: 100 } });
    const program = yield* openDjProgram(canvas, { A: read, B: read }, undefined, () => zoom);
    const a = layers[0]!,
      b = layers[1]!;
    const originalZoom = a.uniforms[7]!;
    next(100);
    program.pause();
    expect(callbacks.size).toBe(0);
    const savedB = b.ticks;
    zoom = 2;
    program.step();
    expect(a.uniforms[7]).toBeCloseTo(2 * originalZoom);
    expect(b.ticks).toBe(savedB);
    expect(callbacks.size).toBe(0);
    program.reset();
    expect(program.stats()).toMatchObject({ tick: 0, running: false });
    expect(b.ticks).toBe(savedB);
    program.step();
    expect(a.ticks).toBe(1);
    expect(program.stats().tick).toBe(1);
    program.resume();
    program.resume();
    expect(callbacks.size).toBe(1);
    next(3000);
    expect(program.stats().longest).toBe(0);
    expect(b.ticks).toBe(savedB + 1);
    expect(b.uniforms[7]).toBeCloseTo(originalZoom);

    program.pause();
    const beforeLoad = program.stats().tick;
    // The programmable mesh uses the same live trim as the fixed-format uniform.
    yield* program.loadPreset(
      "A",
      "PSVERSION_COMP=2\n[preset00]\nzoom=1.5\nfWaveAlpha=0\ncomp_1=`shader_body { ret=GetPixel(uv); }",
    );
    expect(program.stats().tick).toBe(beforeLoad + 1);
    expect(callbacks.size).toBe(0);
    const mesh = layers[2]!.storage;
    // The warp shader receives the authored zoom multiplied by the live trim.
    expect(mesh[warpVertexStart]).toBe(3);
    zoom = 1;
    program.step();
    expect(mesh[warpVertexStart]).toBe(1.5);
  }),
);

it.effect("presents every nominal 60 Hz refresh and paces faster displays at 60 fps", () =>
  Effect.gen(function* () {
    let callback: FrameRequestCallback;
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
      callback = next;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const canvas = document.createElement("canvas");
    Object.defineProperties(canvas, { clientWidth: { value: 100 }, clientHeight: { value: 100 } });
    const program = yield* openDjProgram(canvas, { A: () => 0, B: () => 0 });
    // Chrome's measured 60 Hz callback period was 16.666 ms, exposed to 0.1 ms.
    const presentRefreshes = (period: number, count: number) => {
      for (let i = 0; i < count; i++) callback(Math.round((100 + i * period) * 10) / 10);
      return program.stats().tick;
    };
    expect(presentRefreshes(16.666, 4000)).toBe(4000);
    for (const refreshRate of [90, 120, 144, 175, 240]) {
      program.reset();
      const frames = presentRefreshes(1000 / refreshRate, 10 * refreshRate);
      expect(frames).toBeGreaterThanOrEqual(599);
      expect(frames).toBeLessThanOrEqual(601);
    }
    const beforeStall = program.stats().tick;
    callback!(12000);
    callback!(12006.9);
    expect(program.stats().tick).toBe(beforeStall + 1);
  }),
);
