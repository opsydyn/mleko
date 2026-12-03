import { PNG } from "pngjs";
import { test, expect } from "@playwright/test";

const tone = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;
test("opens the DJ desk over the loaded Player and keeps the second deck across view changes", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("MP3 audio").setInputFiles(tone);
  await expect(page.getByRole("status")).toContainText("left-tone.mp3 ready");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const desk = page.locator("#dj-desk");
  await expect(desk).toBeVisible();
  await expect(desk).toContainText("left-tone.mp3");
  await desk.locator("input[accept*='mp3']").last().setInputFiles(tone);
  await expect(page.getByRole("status")).toContainText("B");
  await expect(desk.locator("canvas")).toBeVisible();
  await page.getByRole("button", { name: "Player", exact: true }).click();
  await expect(desk).toBeHidden();
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(desk.locator("canvas")).toBeVisible();
  await expect(desk.getByText("left-tone.mp3", { exact: true })).toHaveCount(2);
});

test("both transports advance through a mid-mix view change and a rejected B replacement", async ({
  page,
}) => {
  const source = new URL("../../../verification/audio-sync/physical/pulses.mp3", import.meta.url)
    .pathname;
  await page.goto("/");
  await page.getByLabel("MP3 audio").setInputFiles(source);
  await expect(page.getByRole("status")).toContainText("pulses.mp3 ready");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const desk = page.locator("#dj-desk");
  await expect(desk).toBeVisible();
  await expect(desk.getByRole("button", { name: "Pause deck A" })).toBeVisible();
  await desk.getByLabel("Load track for deck B").setInputFiles(source);
  await desk.getByRole("button", { name: "Play deck B" }).click();
  await desk.getByRole("slider", { name: "Crossfader" }).dblclick();
  const times = () => desk.locator(".dj-clock strong").allTextContents();
  await expect.poll(times).not.toContain("00:00.0");
  const before = await times();
  await page.getByRole("button", { name: "Player", exact: true }).click();
  await expect(page.locator("#dj-player-output canvas")).toBeVisible();
  await expect(page.locator("#now-playing")).toContainText("DJ mix");
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect.poll(async () => (await times()).every((v, i) => v > before[i]!)).toBe(true);
  await desk
    .getByLabel("Load track for deck B")
    .setInputFiles({ name: "bad.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("broken") });
  await expect(page.getByRole("status")).toContainText("bad.mp3");
  await expect(desk.getByRole("button", { name: "Pause deck B" })).toBeVisible();
  await expect(desk.getByRole("slider", { name: "Crossfader" })).toHaveAttribute(
    "aria-valuenow",
    "0.5",
  );
});

test("device loss leaves the decks playing and DJ can reopen the Program", async ({ page }) => {
  await page.addInitScript(() => {
    const devices: GPUDevice[] = [];
    const configure = GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure = function (config) {
      devices.push(config.device);
      configure.call(this, config);
    };
    Object.assign(window, { loseGpu: (index: number) => devices[index]!.destroy() });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const desk = page.locator("#dj-desk");
  await expect(desk).toBeVisible();
  const source = new URL("../../../verification/audio-sync/physical/pulses.mp3", import.meta.url)
    .pathname;
  await desk.getByLabel("Load track for deck B").setInputFiles(source);
  await desk.getByRole("button", { name: "Play deck B" }).click();
  await page.evaluate(() => Reflect.get(window, "loseGpu")(0));
  await expect(page.getByRole("status")).toContainText("Player picture lost");
  await page.evaluate(() => Reflect.get(window, "loseGpu")(1));
  await expect(page.getByRole("status")).toContainText("Program output lost");
  const time = desk.locator('.dj-summary[data-side="B"] .dj-clock strong');
  const before = await time.textContent();
  await expect.poll(() => time.textContent()).not.toBe(before);
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("DJ Program ready");
  await expect(desk.getByRole("button", { name: "Pause deck B" })).toBeVisible();
});

test("Player line-in displays the selected A preset after visiting DJ", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext(),
        source = context.createOscillator(),
        stream = context.createMediaStreamDestination();
      source.connect(stream);
      source.start();
      return stream.stream;
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(page.locator("#dj-desk")).toBeVisible();
  await page.getByRole("button", { name: "Player", exact: true }).click();
  const jack = page.getByRole("switch", { name: /^Line in/ });
  await jack.click();
  const playerCanvas = page.locator("main > canvas");
  await expect(playerCanvas).toBeVisible();
  const preset =
    "MILKDROP_PRESET_VERSION=201\nPSVERSION_COMP=2\n[preset00]\nfWaveAlpha=0\ncomp_1=`shader_body { ret=float3(0,1,0); }";
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles({ name: "green.milk", mimeType: "text/plain", buffer: Buffer.from(preset) });
  await expect(page.getByRole("status")).toHaveText("Loaded green.milk");
  await expect
    .poll(async () => {
      const img = PNG.sync.read(await playerCanvas.screenshot()),
        i = (Math.floor(img.height / 2) * img.width + Math.floor(img.width / 2)) * 4;
      return [...img.data.subarray(i, i + 3)];
    })
    .toEqual([0, 255, 0]);
  await jack.click();
  await expect(page.locator("#dj-player-output canvas")).toBeVisible();
});
