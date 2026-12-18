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
  await page.getByRole("button", { name: "Disco mode", exact: true }).click();
  await page.getByRole("button", { name: "Hide controls" }).click();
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

test("corrects a half-time BPM without changing pitch or the other deck", async ({ page }) => {
  await page.addInitScript(() => {
    // Twelve seconds of a click every half second, at the context's own rate, as a real
    // decode gives (docs/adr/0033-audio-at-the-devices-rate.md).
    AudioContext.prototype.decodeAudioData = async function () {
      const rate = this.sampleRate,
        pcm = this.createBuffer(1, rate * 12, rate),
        samples = pcm.getChannelData(0);
      for (let start = 0; start < samples.length; start += rate / 2)
        for (let i = 0; i < rate / 20 && start + i < samples.length; i++)
          samples[start + i] = Math.sin((i / rate) * 6240) * Math.exp(-(i / rate) * 96);
      return pcm;
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(page.locator("#dj-desk")).toBeVisible();
  const desk = page.locator("#dj-desk"),
    deck = desk.locator('.dj-summary[data-side="B"]');
  await desk.getByLabel("Load track for deck B").setInputFiles(tone);
  // The switch is with the deck's transport, beside the key that sets bar 1.
  const count = desk.getByRole("slider", { name: "Beat count for deck B" });
  await expect(count).toHaveAttribute("aria-valuetext", "1×");
  // The deck's display names each reading in words: "BPM 128.0".
  const bpm = deck.locator('.dj-facts [role="img"]').first();
  const detected = Number((await bpm.getAttribute("aria-label"))!.replace("BPM", ""));
  await count.getByText("2×", { exact: true }).click();
  // Doubled from the tempo the deck found, not from its rounded tenth: at 44.1 kHz the
  // tracker finds this click at 120.06, shown as 120.1, and doubled as 240.1.
  const reading = async () => Number((await bpm.getAttribute("aria-label"))!.replace("BPM", ""));
  await expect.poll(reading).toBeGreaterThan(detected * 2 - 0.15);
  expect(await reading()).toBeLessThan(detected * 2 + 0.15);
  await expect(desk.getByRole("slider", { name: "Deck B tempo", exact: true })).toHaveAttribute(
    "aria-valuenow",
    "0",
  );
  await expect(desk.getByRole("slider", { name: "Beat count for deck A" })).toHaveCount(0);
  await desk.getByLabel("Load track for deck B").setInputFiles(tone);
  await expect(count).toHaveAttribute("aria-valuetext", "1×");
});

test("the Needle platter's tonearm lays its stylus in the groove each deck has reached", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const desk = page.locator("#dj-desk");
  await page.getByRole("button", { name: "Desk setup" }).click();
  await page
    .getByRole("slider", { name: "Platter style" })
    .getByText("Needle", { exact: true })
    .click();
  await page.getByRole("button", { name: "Desk setup" }).click();
  await expect(desk.locator(".dj-desk")).toHaveAttribute("data-platter", "Needle");
  await desk.getByLabel("Load track for deck A").setInputFiles(tone);
  await expect(page.getByRole("status")).toContainText("left-tone.mp3");
  // How far each stylus sits from its spindle, in hundredths of the wheel's width.
  const grooves = () =>
    page.evaluate(() =>
      ["A", "B"].map((side) => {
        const wheel = document.querySelector(`[aria-label="Deck ${side} jog"]`)!;
        const box = wheel.getBoundingClientRect();
        const tip = wheel.querySelector('[data-part="stylus"]')!.getBoundingClientRect();
        const x = ((tip.x + tip.width / 2 - box.x) / box.width) * 100 - 50;
        const y = ((tip.y + tip.height / 2 - box.y) / box.height) * 100 - 50;
        return Math.round(Math.hypot(x, y));
      }),
    );
  // A's stylus is in the lead-in groove of its record; B has no record, so its arm is parked.
  await expect.poll(grooves).toEqual([40, 47]);
  // Turning A's platter to 0.9 s of the 2 s track carries its stylus 45% of the way in.
  await desk.locator('[aria-label="Deck A jog"]').focus();
  for (let turn = 0; turn < 4; turn++) await page.keyboard.press("PageUp");
  await expect(desk.locator('[aria-label="Deck A jog"]')).toHaveAttribute(
    "aria-valuetext",
    "00:00.9",
  );
  await expect.poll(grooves).toEqual([Math.round(40 - 16 * 0.45), 47]);
  // The arm lies over the platter but never takes a hand: a drag that starts on the stylus
  // turns the record under it, clockwise, so the track moves on.
  const jog = desk.locator('[aria-label="Deck A jog"]');
  const box = (await jog.boundingBox())!;
  const tip = (await jog.locator('[data-part="stylus"]').boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const from = { x: tip.x + tip.width / 2, y: tip.y + tip.height / 2 };
  const radius = Math.hypot(from.x - centre.x, from.y - centre.y);
  const start = Math.atan2(from.y - centre.y, from.x - centre.x);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step++) {
    const angle = start + (step / 8) * (Math.PI / 3);
    await page.mouse.move(centre.x + radius * Math.cos(angle), centre.y + radius * Math.sin(angle));
  }
  await page.mouse.up();
  await expect.poll(async () => (await jog.getAttribute("aria-valuetext"))! > "00:00.9").toBe(true);
});

test("each setup panel is put away by Escape or a press outside it, and its switches still work", async ({
  page,
}) => {
  await page.goto("/");
  // The Player's, then the desk's.
  for (const [name, choice, option, elsewhere] of [
    ["Player setup", "Panel finish", "Satin", "header"],
    ["Desk setup", "Platter style", "Halo", ".dj-program"],
  ] as const) {
    if (name === "Desk setup") await page.getByRole("button", { name: "DJ", exact: true }).click();
    const key = page.getByRole("button", { name });
    const panel = page.getByRole("group", { name });
    await expect(panel).toBeHidden();
    await key.click();
    await expect(panel).toBeVisible();
    await expect(key).toHaveAttribute("aria-expanded", "true");
    // A press on the panel is not a press outside it.
    const picked = page.getByRole("slider", { name: choice, exact: true });
    await picked.getByText(option, { exact: true }).click();
    await expect(picked).toHaveAttribute("aria-valuetext", option);
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(key).toHaveAttribute("aria-expanded", "false");
    await key.click();
    await expect(panel).toBeVisible();
    // A press at a place on the page, whatever is there: the pointer's own click.
    const box = (await page.locator(elsewhere).first().boundingBox())!;
    await page.mouse.click(box.x + 5, Math.max(5, box.y + 5));
    await expect(panel).toBeHidden();
  }
});

test("the view buttons use the vinyl cursor and respect forced colours", async ({ page }) => {
  await page.goto("/");
  const icons = page.locator("#view-controls button svg");
  await expect(icons).toHaveCount(4);
  for (const icon of await icons.all()) {
    await icon.hover();
    await expect(icon).toHaveCSS("cursor", /vinyl\.svg"\) 2 2, pointer$/, { timeout: 1500 });
  }
  await page.emulateMedia({ forcedColors: "active" });
  await expect(icons.first()).toHaveCSS("cursor", "pointer");
});
