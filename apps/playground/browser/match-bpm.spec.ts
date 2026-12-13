import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const tapCode = readFileSync(
  new URL("../../../verification/audio-sync/audio-tap.js", import.meta.url),
  "utf8",
);
const longFiles = process.env.MLEKO_MATCH_FIXTURES;
const duration = longFiles ? 120 : 8;
const fixture = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;

test("matches the rendered tempo of both decks and keeps manual control", async ({ page }) => {
  test.setTimeout((duration + 45) * 1000);
  await page.addInitScript((synthetic) => {
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(options?: AudioContextOptions) {
        super({ ...options, sinkId: { type: "none" } } as AudioContextOptions);
      }
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (
      this: AudioNode,
      ...args: [AudioNode | AudioParam, number?, number?]
    ) {
      if (this instanceof GainNode && args[0] === this.context.destination)
        Reflect.set(window, "matchMaster", this);
      return Reflect.apply(connect, this, args);
    } as typeof connect;
    if (synthetic) {
      let loads = 0;
      AudioContext.prototype.decodeAudioData = async function () {
        const side = loads++ % 2,
          rate = this.sampleRate,
          bpm = side ? 124 : 128;
        const buffer = this.createBuffer(2, rate * 22, rate);
        const left = buffer.getChannelData(0),
          right = buffer.getChannelData(1);
        for (let beat = 0; ; beat++) {
          const start = Math.round(rate * (0.2 + (beat * 60) / bpm));
          if (start + 2400 > left.length) break;
          for (let i = 0; i < 2400; i++) {
            const value = Math.sin(i * 0.15) * Math.exp(-i / 500);
            // The analyser reads left. B's quiet left copy stays below the master pulse threshold.
            left[start + i] = side ? value * 0.01 : value;
            right[start + i] = side ? value : 0;
          }
        }
        return buffer;
      };
    }
  }, !longFiles);

  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const match = (side: string, other: string) =>
    page.getByRole("button", { name: "Match deck " + side + " BPM to deck " + other });
  const pitch = (side: string) =>
    page.getByRole("slider", { name: "Deck " + side + " tempo", exact: true });
  // The deck's display names each reading in words: "BPM 128.0".
  const bpm = async (side: string) =>
    Number(
      (await page
        .locator('.dj-summary[data-side="' + side + '"] .dj-facts [role="img"]')
        .first()
        .getAttribute("aria-label"))!.replace("BPM", ""),
    );
  const beatCount = (side: string) =>
    page.getByRole("slider", { name: "Beat count for deck " + side });
  // A press on a printed count goes straight to it.
  const setCount = (side: string, count: string) =>
    beatCount(side).getByText(count, { exact: true }).click();

  await match("B", "A").click();
  await expect(page.getByRole("status")).toContainText("Load a track on both decks");
  for (const [side, sourceBpm] of [
    ["A", 128],
    ["B", 124],
  ] as const) {
    await page
      .getByLabel("Load track for deck " + side)
      .setInputFiles(longFiles ? longFiles + "/" + side + ".mp3" : fixture);
    await expect(beatCount(side)).toBeVisible();
    if ((await bpm(side)) < sourceBpm * 0.7) await setCount(side, "2×");
    await expect.poll(async () => Math.abs((await bpm(side)) - sourceBpm)).toBeLessThan(0.3);
  }
  const originalCount = (await beatCount("B").getAttribute("aria-valuetext"))!;
  await setCount("B", originalCount === "2×" ? "1×" : "½×");
  // A deck counted at half the other's time is on the same beat, and is matched to it.
  await match("B", "A").click();
  await expect(page.getByRole("status")).toContainText("half deck A’s count");
  expect(Number(await pitch("B").getAttribute("aria-valuenow"))).toBeCloseTo(
    100 * (128 / 124 - 1),
    0,
  );
  await setCount("B", originalCount);
  await pitch("B").dblclick();
  await expect(pitch("B")).toHaveAttribute("aria-valuenow", "0");

  await pitch("A").press("ArrowUp");
  const referencePitch = Number(await pitch("A").getAttribute("aria-valuenow"));
  expect(referencePitch).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Play deck A", exact: true }).click();
  const position = page.getByRole("slider", { name: "Deck B position", exact: true });
  await position.press("ArrowRight");
  const cue = await position.getAttribute("aria-valuetext");
  await match("B", "A").press("Enter");
  await expect(position).toHaveAttribute("aria-valuetext", cue!);
  await expect(page.getByRole("status")).toContainText("Deck B matched deck A");
  await expect(page.getByRole("button", { name: "Play deck B", exact: true })).toBeVisible();
  const appliedPitch = Number(await pitch("B").getAttribute("aria-valuenow"));
  expect(appliedPitch).toBeCloseTo(100 * ((128 * (1 + referencePitch / 100)) / 124 - 1), 0);
  await expect(pitch("B")).toHaveAttribute("aria-valuetext", "+" + appliedPitch.toFixed(2) + "%");
  await page.getByRole("slider", { name: "Crossfader", exact: true }).dblclick();
  await page.getByRole("button", { name: "Play deck B", exact: true }).click();
  const capture = (seconds: number, module: string) =>
    page.evaluate(
      async ({ tapCode, duration }) => {
        const master: GainNode = Reflect.get(window, "matchMaster");
        const ctx = master.context;
        if (tapCode) {
          const url = URL.createObjectURL(new Blob([tapCode], { type: "application/javascript" }));
          try {
            await ctx.audioWorklet.addModule(url);
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        const split = ctx.createChannelSplitter(2);
        master.connect(split);
        const hits: number[][] = [[], []];
        const taps = hits.map((onsets, side) => {
          const tap = new AudioWorkletNode(ctx, "mleko-measure-pulse");
          tap.port.onmessage = ({ data }: MessageEvent<number>) => onsets.push(data);
          split.connect(tap, side);
          tap.connect(ctx.destination);
          return tap;
        });
        await new Promise((resolve) => setTimeout(resolve, duration * 1000));
        master.disconnect(split);
        split.disconnect();
        for (const tap of taps) tap.disconnect();
        return hits;
      },
      { tapCode: module, duration: seconds },
    );
  // Measure before and after the live gesture at the same fader position.
  await pitch("B").dblclick();
  const unmatched = await capture(4, tapCode);
  const measuredBpm = (times: number[]) => (60 * (times.length - 1)) / (times.at(-1)! - times[0]!);
  // Attaching a tap partway through a pulse can truncate its first onset.
  const beforeBpm = unmatched.map((times) => measuredBpm(times.slice(1)));
  expect(beforeBpm[1]).toBeCloseTo(124, 0);
  expect(beforeBpm[0]! - beforeBpm[1]!).toBeGreaterThan(3.5);
  await match("B", "A").click();
  const matchedPitch = Number(await pitch("B").getAttribute("aria-valuenow"));
  // Let the platter's 60 ms motor response settle before sampling steady spacing.
  await page.waitForTimeout(700);
  const hits = await capture(duration, "");
  const targetBpm = 128 * (1 + referencePitch / 100);
  const intervals = hits.map((onsets) => {
    const times = onsets.slice(1);
    expect(times.length).toBeGreaterThan((duration * targetBpm) / 60 - 3);
    for (let i = 1; i < times.length; i++)
      expect(Math.abs(times[i]! - times[i - 1]! - 60 / targetBpm)).toBeLessThan(0.003);
    return (times.at(-1)! - times[0]!) / (times.length - 1);
  });
  const driftMsPerMinute = 60000 * (intervals[1]! / intervals[0]! - 1);
  expect(Math.abs(driftMsPerMinute)).toBeLessThan(50);
  await test.info().attach("match-bpm.json", {
    contentType: "application/json",
    body: JSON.stringify({
      duration,
      sampleRate: 48000,
      referencePitch,
      appliedPitch: matchedPitch,
      beforeBpm,
      beforeOnsets: unmatched,
      targetBpm,
      intervals,
      driftMsPerMinute,
      onsets: hits,
    }),
  });

  const before = await pitch("B").getAttribute("aria-valuenow");
  await pitch("A").press("ArrowDown");
  await expect(pitch("B")).toHaveAttribute("aria-valuenow", before!);
  await match("A", "B").click();
  await expect(page.getByRole("status")).toContainText("Deck A matched deck B");
  await expect(page.getByRole("button", { name: "Pause deck A", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause deck B", exact: true })).toBeVisible();
});

test("an unknown BPM leaves the destination fader alone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  for (const side of ["A", "B"]) {
    await page.getByLabel("Load track for deck " + side).setInputFiles(fixture);
    await expect(page.locator('.dj-summary[data-side="' + side + '"] .dj-filename')).toHaveText(
      "left-tone.mp3",
    );
  }
  const slider = page.getByRole("slider", { name: "Deck B tempo", exact: true });
  await slider.press("ArrowUp");
  const pitch = await slider.getAttribute("aria-valuenow");
  await page.getByRole("button", { name: "Match deck B BPM to deck A" }).click();
  await expect(page.getByRole("status")).toContainText("detected BPM");
  await expect(slider).toHaveAttribute("aria-valuenow", pitch!);
});
