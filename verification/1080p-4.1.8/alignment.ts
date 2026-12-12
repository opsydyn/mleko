import { createAnalysis, fillFixture } from "../../packages/audio/src/index";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
const dir = process.argv[2]!;
const native = JSON.parse(readFileSync(join(dir, "native.json"), "utf8"));
const bytes = readFileSync(join(dir, "0/signals.f32"));
const hash = createHash("sha256").update(bytes).digest("hex");
if (native.presets.some((p: { trace: string }) => p.trace !== hash))
  throw Error("Native analysis differs by preset");
const trace = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
const analysis = createAnalysis(),
  pcm = new Float32Array(1600);
let stereo = 0,
  bass = 0,
  volume = 0,
  time = 0;
for (let tick = 0; tick < 3600; tick++) {
  fillFixture(tick % 120, pcm);
  const s = analysis.update(pcm, tick),
    p = tick * 963;
  time = Math.max(time, Math.abs(trace[p]! - Math.fround((tick + 2) / 60)));
  bass = Math.max(bass, Math.abs(s.bassAtt - trace[p + 1]!));
  volume = Math.max(volume, Math.abs(s.volume - trace[p + 2]!) / Math.max(1, trace[p + 2]!));
  for (let i = 0; i < 480; i++)
    stereo = Math.max(
      stereo,
      Math.abs(s.left[i]! - trace[p + 3 + i]!),
      Math.abs(s.right[i]! - trace[p + 483 + i]!),
    );
}
const result = {
  hash,
  frames: trace.length / 963,
  maxTimeSeconds: time,
  maxStereo: stereo,
  maxBassAtt: bass,
  maxRelativeVolume: volume,
};
console.log(result);
writeFileSync(join(dir, "alignment.json"), JSON.stringify(result, null, 2) + "\n");
