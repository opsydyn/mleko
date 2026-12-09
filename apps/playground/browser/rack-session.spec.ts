import { expect, test, type Page } from "@playwright/test";

// The Rack view in the running session: deck A is its Track, and plays on across views.

const tone = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;

// Every track decodes to a steady tone, and a tap on the master measures the longest
// stretch of silence once started: a dropout in the audio shows there as a gap.
function steadyToneAndTap() {
  const Native = window.AudioContext;
  window.AudioContext = class extends Native {
    constructor(options?: AudioContextOptions) {
      super({ ...options, sinkId: { type: "none" } } as AudioContextOptions);
    }
  };
  AudioContext.prototype.decodeAudioData = async function () {
    const rate = this.sampleRate,
      buffer = this.createBuffer(2, rate * 60, rate);
    for (const channel of [0, 1]) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i++)
        data[i] = 0.4 * Math.sin((2 * Math.PI * 220 * i) / rate);
    }
    return buffer;
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (
    this: AudioNode,
    ...args: [AudioNode | AudioParam, number?, number?]
  ) {
    if (this instanceof GainNode && args[0] === this.context.destination)
      Reflect.set(window, "rackMaster", this);
    return Reflect.apply(connect, this, args);
  } as typeof connect;
  const code = `registerProcessor("rack-gap-tap", class extends AudioWorkletProcessor {
    constructor() { super(); this.run = 0; this.longest = 0; this.heard = 0; }
    process(inputs) {
      const channel = inputs[0]?.[0];
      for (let i = 0; i < 128; i++) {
        const quiet = !channel || Math.abs(channel[i]) < 0.005;
        this.run = quiet ? this.run + 1 : 0;
        if (!quiet) this.heard++;
        this.longest = Math.max(this.longest, this.run);
      }
      this.port.postMessage({ longestMs: (this.longest / sampleRate) * 1000, heard: this.heard });
      return true;
    }
  });`;
  let reading = { longestMs: 0, heard: 0 };
  Object.assign(window, {
    async startTap() {
      const master: GainNode = Reflect.get(window, "rackMaster");
      const context = master.context as AudioContext;
      await context.audioWorklet.addModule(
        URL.createObjectURL(new Blob([code], { type: "text/javascript" })),
      );
      const tap = new AudioWorkletNode(context, "rack-gap-tap");
      tap.port.onmessage = (event) => (reading = event.data);
      master.connect(tap);
    },
    tap: () => reading,
  });
}

// The page's own message line; the Rack has status lines of its own.
const said = (page: Page) => page.locator("#status");
const tap = (page: Page) =>
  page.evaluate(() => Reflect.get(window, "tap")() as { longestMs: number; heard: number });
const view = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const rackPosition = (page: Page) =>
  page
    .locator('[data-rack-module="track"]')
    .getByRole("slider", { name: "Track position" })
    .getAttribute("aria-valuetext");

async function playTone(page: Page) {
  await page.addInitScript(steadyToneAndTap);
  await page.goto("/");
  await page.getByLabel("MP3 audio").setInputFiles(tone);
  await expect(said(page)).toContainText("ready");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(said(page)).toContainText("Playing");
}

test("keeps deck A playing, with no gap at the tap, across Player, Rack, DJ and Rack", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await playTone(page);
  await page.evaluate(() => Reflect.get(window, "startTap")());
  await expect.poll(async () => (await tap(page)).heard).toBeGreaterThan(0);

  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  await expect(page.locator("#rack-view")).toBeVisible();
  await expect(page.locator("main > canvas")).toBeHidden();
  // The Track module is deck A, as it plays.
  await expect(
    page.locator('[data-rack-module="track"]').getByRole("button", { name: "Pause" }),
  ).toBeVisible();
  const first = await rackPosition(page);
  await expect.poll(() => rackPosition(page)).not.toBe(first);
  // Each view is held a while, so the tap hears it.
  await page.waitForTimeout(500);
  for (const milk of ["A", "B", "C"])
    await expect(page.getByRole("img", { name: `Milk ${milk} running` })).toHaveCount(1);

  await view(page, "DJ");
  await expect(said(page)).toHaveText("DJ Program ready");
  await expect(page.locator("#rack-view")).toBeHidden();
  const clock = page.locator('#dj-desk .dj-summary[data-side="A"] .dj-clock strong');
  const before = await clock.textContent();
  await expect.poll(() => clock.textContent()).not.toBe(before);
  await page.waitForTimeout(500);

  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  const again = await rackPosition(page);
  await expect.poll(() => rackPosition(page)).not.toBe(again);
  await page.waitForTimeout(500);

  await view(page, "Player");
  await expect(page.locator("#rack-view")).toBeHidden();
  const reading = await tap(page);
  expect(reading.heard).toBeGreaterThan(48000);
  expect(reading.longestMs).toBeLessThan(20);
  expect(errors).toEqual([]);
});

test("drives deck A from the Rack's own transport and loads a track there", async ({ page }) => {
  await playTone(page);
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  const track = page.locator('[data-rack-module="track"]');
  await track.getByRole("button", { name: "Pause" }).click();
  await expect(said(page)).toContainText("Paused");
  // The Track module reads deck A every tenth of a second; let it catch up.
  await page.waitForTimeout(300);
  const held = await rackPosition(page);
  await page.waitForTimeout(400);
  expect(await rackPosition(page)).toBe(held);
  await track.getByRole("button", { name: "Play" }).click();
  await expect.poll(() => rackPosition(page)).not.toBe(held);
  // A track chosen on the Track module is deck A's, and the Player has it too.
  await track
    .getByLabel("Load an MP3 into the Track")
    .setInputFiles({ name: "second.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("x") });
  await expect(said(page)).toContainText("second.mp3 ready");
  await view(page, "Player");
  await expect(page.getByLabel("MP3 audio")).toBeAttached();
  await expect(page.locator("#controls")).toContainText("second");
});
