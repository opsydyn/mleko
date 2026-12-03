import { fileURLToPath } from "node:url";
import { build } from "vite";
import { expect, it, vi } from "vitest";
import type { PlatterCommand } from "./platter-protocol";

import "./platter-processor";

interface Worklet {
  port: { onmessage: (message: { data: PlatterCommand }) => void };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
const registration = vi.hoisted(() => {
  const registered: { processor?: new () => Worklet } = {};
  vi.stubGlobal(
    "AudioWorkletProcessor",
    class {
      port = { postMessage() {} };
    },
  );
  vi.stubGlobal("registerProcessor", (_name: string, type: new () => Worklet) => {
    registered.processor = type;
  });
  return registered;
});
vi.unstubAllGlobals();

it("bundles the platter worklet without any runtime dependencies", async () => {
  const bundle = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL("./platter-processor.ts", import.meta.url)),
        formats: ["es"],
        fileName: "platter",
      },
      minify: true,
    },
  });
  const [result] = Array.isArray(bundle) ? bundle : [bundle];
  if (!result || !("output" in result)) throw new Error("Expected a worklet build");
  const chunks = result.output.filter((item) => item.type === "chunk");
  expect(chunks).toHaveLength(1);
  const chunk = chunks[0]!;
  expect(Object.keys(chunk.modules).filter((name) => name.includes("/node_modules/"))).toEqual([]);
  expect(chunk.imports).toEqual([]);
  expect(Buffer.byteLength(chunk.code)).toBeLessThan(4096);
});

it("bridges a stereo cue jump and immediate stop without an isolated full-scale step", () => {
  vi.stubGlobal("sampleRate", 48000);
  vi.stubGlobal("currentFrame", 0);
  try {
    if (!registration.processor) throw new Error("No platter worklet registered");
    const unit = new registration.processor();
    const send = (data: PlatterCommand) => unit.port.onmessage({ data });
    const block = () => {
      const left = new Float32Array(128),
        right = new Float32Array(128);
      unit.process([], [[left, right]]);
      for (let i = 0; i < left.length; i++) expect(right[i]! + left[i]!).toBe(0);
      return left;
    };
    const signal = new Float32Array(4096).fill(0.8);
    signal.fill(-0.8, 2048);
    send({ _tag: "Load", left: signal, right: Float32Array.from(signal, (v) => -v) });
    send({ _tag: "Transport", on: true });
    const start = block();
    send({ _tag: "Seek", seconds: 2048 / 48000, jump: 1 });
    const jump = block();
    send({ _tag: "Transport", on: false });
    const stop = block();
    const whole = [0, ...start, ...jump, ...stop];
    const maxJump = Math.max(...whole.slice(1).map((v, i) => Math.abs(v - whole[i]!)));
    expect(maxJump).toBeLessThan(0.026);
    expect(start[63]).toBeCloseTo(0.8, 6);
    expect(jump[63]).toBeCloseTo(-0.8, 6);
    expect(stop[63]).toBe(0);
    send({ _tag: "Dispose" });
    expect(unit.process([], [])).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
