// Run with Bun. The optional source argument allows the same probe to measure a prior revision.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const source = process.argv[2] ?? "packages/audio/src/platter.ts";
const { createPlatter, render } = await import(pathToFileURL(resolve(source)));
const sampleRate = 48000;
const frames = 128;
const responses = [];
for (const hz of [1000, 10000, 15000, 18000, 20000]) {
  const input = Float32Array.from(
    { length: sampleRate * 4 },
    (_, n) => 0.5 * Math.sin((2 * Math.PI * hz * n) / sampleRate),
  );
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const platter = createPlatter();
  platter.motor = 1;
  let original = 0,
    played = 0;
  for (let first = 0; first < 3 * sampleRate; first += frames) {
    render(platter, input, input, left, right, sampleRate);
    for (let i = 0; i < frames; i++) {
      if (first + i < 2 * sampleRate || first + i >= 3 * sampleRate) continue;
      original += input[first + i] ** 2;
      played += left[i] ** 2;
    }
  }
  responses.push({ hz, gainDb: Number((10 * Math.log10(played / original)).toFixed(6)) });
}
console.log(JSON.stringify(responses, null, 2));
