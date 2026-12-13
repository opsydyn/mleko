// Runs a preset's frame equations for 120 frames with the reference harness's clock and audio,
// and returns q1 to q8 after each frame as float32 bits, as the shaders receive them.
import { createAnalysis, fillFixture } from "../../../packages/audio/src/index.ts";
import { legacyPreset } from "../../../packages/mleko/src/legacy-preset.ts";

function frames(text: string): string[] {
  const preset = legacyPreset(text);
  const init = preset.equations("per_frame_init");
  const frame = preset.equations("per_frame");
  const audio = { bass: 0, mid: 0, treb: 0, bass_att: 0, mid_att: 0, treb_att: 0 };
  const f: Record<string, number> = Object.create(null);
  Object.assign(f, audio, { time: Math.fround(1 / 60), frame: 0, fps: 60, progress: 0 });
  init(f);
  const start = Array.from({ length: 32 }, (_, i) => f["q" + (i + 1)] ?? 0);
  const analysis = createAnalysis();
  const pcm = new Float32Array(1600);
  const bits = new Uint32Array(new Float32Array(8).buffer);
  const view = new Float32Array(bits.buffer);
  const lines: string[] = [];
  for (let tick = 0; tick < 120; tick++) {
    fillFixture(tick, pcm);
    const s = analysis.update(pcm, tick);
    Object.assign(f, {
      time: Math.fround((tick + 2) / 60),
      frame: tick,
      fps: 60,
      bass: s.immediate[0],
      mid: s.immediate[1],
      treb: s.immediate[2],
      bass_att: s.attenuated[0],
      mid_att: s.attenuated[1],
      treb_att: s.attenuated[2],
    });
    start.forEach((q, i) => (f["q" + (i + 1)] = q));
    frame(f);
    for (let i = 0; i < 8; i++) view[i] = f["q" + (i + 1)]!;
    lines.push(tick + 1 + " " + [...bits].map((b) => b.toString(16).padStart(8, "0")).join(" "));
  }
  return lines;
}

(globalThis as { replayFrames?: typeof frames }).replayFrames = frames;
