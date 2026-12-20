import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

// Whether a track cut in two plays on without a click, as the deck joins them
// (docs/adr/0032-listening-like-a-streaming-service.md, slice 3c). The deck's join is
// exact to the sample (platter-worklet.test.ts), so what is left to show is the decoder's:
// that neither half comes with silence or a step at the cut. Each half is decoded as the
// Player decodes a queued track, whole by decodeAudioData at the page's rate, and the two
// laid end to end. The tone was cut at sample 44 137 of 88 200 (fixtures/split-tone.sh).

const fixture = (name: string) => [...readFileSync(new URL(`fixtures/${name}`, import.meta.url))];

for (const format of ["flac", "mp3"]) {
  test(`a tone cut in two as ${format.toUpperCase()} joins with no step and no silence at the cut`, async ({
    page,
  }) => {
    await page.goto("/");
    const joined = await page.evaluate(
      async ([first, second]) => {
        const context = new AudioContext();
        const decode = (bytes: Array<number>) =>
          context.decodeAudioData(new Uint8Array(bytes).buffer);
        const [a, b] = [await decode(first!), await decode(second!)];
        const rate = context.sampleRate;
        await context.close();
        const left = new Float32Array(a.length + b.length);
        left.set(a.getChannelData(0));
        left.set(b.getChannelData(0), a.length);
        const step = (from: number, to: number) => {
          let most = 0;
          for (let at = from; at < to - 1; at++)
            most = Math.max(most, Math.abs(left[at + 1]! - left[at]!));
          return most;
        };
        // The longest run of near silence within 50 ms either side of the cut.
        const near = Math.round(rate * 0.05);
        let quiet = 0;
        let run = 0;
        for (let at = a.length - near; at < a.length + near; at++) {
          run = Math.abs(left[at]!) < 0.02 ? run + 1 : 0;
          quiet = Math.max(quiet, run);
        }
        return {
          rate,
          frames: [a.length, b.length],
          // The steepest step from one sample to the next, at the cut and in each half's
          // middle, where the tone is whole.
          atCut: step(a.length - 4, a.length + 4),
          inFirst: step(Math.round(a.length * 0.25), Math.round(a.length * 0.75)),
          inSecond: step(
            a.length + Math.round(b.length * 0.25),
            a.length + Math.round(b.length * 0.75),
          ),
          quiet,
        };
      },
      [fixture(`split-tone-first.${format}`), fixture(`split-tone-second.${format}`)],
    );
    test.info().annotations.push({ type: "join", description: JSON.stringify(joined) });
    // Each half is all of its samples, at the page's rate: none trimmed, no padding left in.
    const scale = joined.rate / 44_100;
    expect(Math.abs(joined.frames[0]! - 44_137 * scale)).toBeLessThanOrEqual(1);
    expect(Math.abs(joined.frames[1]! - 44_063 * scale)).toBeLessThanOrEqual(1);
    // No silence at the cut: the tone crosses zero there as it does anywhere, for a sample
    // or two.
    expect(joined.quiet).toBeLessThanOrEqual(3);
    const steepest = Math.max(joined.inFirst, joined.inSecond);
    if (format === "flac") {
      // Lossless: the cut is a step like any other in the tone.
      expect(joined.atCut).toBeLessThanOrEqual(steepest * 1.05);
      return;
    }
    // MP3 is lossy, and worst at a file's edges: each half was encoded on its own, and the
    // last and first few dozen samples are off the tone by about 100 times its error in the
    // middle (0.03 to 0.05 against 0.0003), with the halves aligned to the sample. That is
    // about 4 times the tone's steepest step at the cut, which can be heard as a faint click
    // on a pure tone. It is the encoding's, not the decoder's or the deck's; held here so a
    // decoder that added silence or slipped a half would show.
    expect(joined.atCut).toBeLessThanOrEqual(steepest * 6);
  });
}
