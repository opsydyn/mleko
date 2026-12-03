import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fftWindow } from "../../../packages/audio/src/fft-window";
import { fillFixture } from "../../../packages/audio/src/index";

const path = process.argv[2];
if (!path) throw Error("Supply a WIDMO_FFT_TRACE capture");
const bytes = readFileSync(path);
const expected = 480 + 512 + 20 + 120 * 2 * 576;
if (bytes.length !== 4 * expected) throw Error("Incomplete stereo FFT trace");
const f = Math.fround,
  pi = f(Math.PI);
const differences = [];
let index = 0;
const read = () => bytes.readFloatLE(4 * index++);
for (let i = 0; i < 480; i++) {
  const native = read();
  const prior = f(0.5 + 0.5 * f(Math.sin(f(i * f(f(1 / 480) * 2 * pi) - f(pi * 0.5)))));
  if (prior !== native) differences.push({ index: i, prior, native });
  if (fftWindow[i] !== native) throw Error("Window coefficient " + i);
}
for (let i = 0; i < 512; i++)
  if (read() !== f(f(-0.02) * f(Math.log(1 - i / 512)))) throw Error("FFT equalization bin " + i);
for (let size = 2; size <= 1024; size *= 2) {
  const angle = f((-2 * pi) / size);
  if (read() !== f(Math.cos(angle)) || read() !== f(Math.sin(angle)))
    throw Error("FFT stage " + size);
}
const pcm = new Float32Array(1600);
for (let frame = 0; frame < 120; frame++) {
  fillFixture(frame, pcm);
  for (let channel = 0; channel < 2; channel++) {
    for (let i = 0; i < 576; i++) {
      const at = (224 + i) * 2 + channel;
      const previous = i === 0 ? at : at - 2;
      if (read() !== f(64 * (pcm[at]! + pcm[previous]!))) throw Error("FFT input frame " + frame);
    }
  }
}
console.log(
  JSON.stringify(
    {
      windowSHA256: createHash("sha256")
        .update(bytes.subarray(0, 480 * 4))
        .digest("hex"),
      differences,
      windowCoefficientsCompared: fftWindow.length,
      equalizationBinsCompared: 512,
      twiddleComponentsCompared: 20,
      stereoInputSamplesCompared: index - 1012,
    },
    null,
    2,
  ),
);
