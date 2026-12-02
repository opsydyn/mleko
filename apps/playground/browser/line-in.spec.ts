import { test, expect } from "@playwright/test";

// A tone made in the page stands in for an audio interface: the browser's own
// `getUserMedia` does not answer in this headless Chrome, even with its made-up devices
// and permission given. Everything after the stream is handed over is the real path,
// from a live `MediaStream` through the analyzer to the buffer the visualiser draws from.
test("a plugged-in line input drives the picture, and unplugging gives it back", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const tone = context.createOscillator();
      const out = context.createMediaStreamDestination();
      tone.frequency.value = 440;
      tone.connect(out);
      tone.start();
      return out.stream;
    };
    const write = GPUQueue.prototype.writeBuffer;
    Object.assign(window, { loudest: 0 });
    GPUQueue.prototype.writeBuffer = function (...args) {
      const data = args[2];
      if (data instanceof Float32Array && data.length === 960) {
        const peak = data.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
        Object.assign(window, { loudest: Math.max(peak, Reflect.get(window, "loudest")) });
      }
      return Reflect.apply(write, this, args);
    };
  });
  await page.setViewportSize({ width: 960, height: 1100 });
  await page.goto("/?probe");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const jack = page.getByRole("switch", { name: /^Line in/ });
  await expect(jack).toHaveAttribute("aria-checked", "false");

  await jack.click();
  await expect(jack).toHaveAttribute("aria-checked", "true");
  await expect(status).toHaveText(/^Listening to /);
  // The device's name becomes part of the jack's, and of the page's heading.
  await expect(jack).toHaveAccessibleName(/^Line in, .+/);
  await expect(page.locator("header span")).toContainText("line in · ");

  // Forget what the built-in signal drew, then wait for the tone to arrive in what the
  // visualiser is given, and for the jack's lamp to show it.
  await page.evaluate(() => Object.assign(window, { loudest: 0 }));
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "loudest")), { timeout: 15_000 })
    .toBeGreaterThan(0.01);
  await expect(jack).toHaveAttribute("data-signal", "", { timeout: 15_000 });

  // The live source owns the picture even while the underlying file is loaded or ends.
  const track = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;
  await page.getByLabel("MP3 audio").setInputFiles(track);
  await expect(status).toContainText("left-tone.mp3 ready");
  const graph = () => page.evaluate(() => window.widmoGraph.stats());
  expect.soft((await graph()).running).toBe(true);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(status).toContainText("Finished left-tone.mp3");
  const endedAt = (await graph()).tick;
  await expect.poll(async () => (await graph()).tick).toBeGreaterThan(endedAt + 2);
  await expect(jack).toHaveAttribute("data-signal", "");

  await jack.click();
  await expect(jack).toHaveAttribute("aria-checked", "false");
  await expect(status).toHaveText("Line in unplugged");
  await expect(jack).toHaveAccessibleName("Line in");
  await expect(page.locator("header span")).not.toContainText("line in");
  expect((await graph()).running).toBe(false);
});
