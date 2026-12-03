// Run with Bun. Compare a two-point linear sampler with the real DJ platter at
// the same constant fractional position and rate. Both see identical decoded PCM.
import { createPlatter, render, step } from "../../packages/audio/src/platter.ts";

const rate = 48000,
  size = 4800,
  start = 5000;
const measurements = [];
for (const [hz, ratio] of [
  [18000, 1.08],
  [20000, 0.92],
  [20000, 1.5],
  [20000, 2],
]) {
  const source = Float32Array.from({ length: rate }, (_, i) =>
    Math.sin((2 * Math.PI * hz * i) / rate),
  );
  let platter = createPlatter();
  platter.position = start;
  platter = step(platter, { _tag: "Tempo", ratio }, rate);
  platter = step(platter, { _tag: "Transport", on: true }, rate);
  const left = new Float32Array(size),
    right = new Float32Array(size);
  render(platter, source, source, left, right, rate);
  let linearPower = 0,
    measuredPower = 0;
  for (let i = 0; i < size; i++) {
    const x = start + i * ratio,
      n = Math.floor(x);
    const linear = source[n] + (x - n) * (source[n + 1] - source[n]);
    linearPower += linear * linear;
    measuredPower += left[i] * left[i];
  }
  const db = (sum) => Number((10 * Math.log10((2 * sum) / size)).toFixed(5));
  measurements.push({
    sourceHz: hz,
    tempoRatio: ratio,
    linearReferenceDb: db(linearPower),
    djRenderDb: db(measuredPower),
  });
}
console.log(
  JSON.stringify(
    { sampleRate: rate, frames: size, reference: "RMS relative to input sine", measurements },
    null,
    2,
  ),
);
