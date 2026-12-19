import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
const milk = readFileSync(
  new URL("../../../verification/fixtures/first-light.milk", import.meta.url),
  "utf8",
);
test("applies local preset data, plays decoded MP3 samples and preserves active files after rejection", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const write = GPUQueue.prototype.writeBuffer;
    GPUQueue.prototype.writeBuffer = function (...args) {
      const data = args[2];
      if (data instanceof Float32Array && data.length === 960)
        Object.assign(window, {
          lastWave: [Math.max(...data.subarray(0, 480)), Math.max(...data.subarray(480))],
        });
      return Reflect.apply(write, this, args);
    };
  });
  // A tall window, so the canvas this test later sizes to 640 by 400 still fits above the
  // transport. In the default window it would run under the buttons and take their clicks,
  // and the test would then depend on how tall the transport happens to be.
  await page.setViewportSize({ width: 960, height: 1100 });
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const preset = page.getByLabel("MilkDrop preset"),
    audio = page.getByLabel("MP3 audio");
  const setMilk = (name: string, text: string) =>
    preset.setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  await setMilk(
    "blue.milk",
    milk.replace("ib_r=0.950000", "ib_r=0.02").replace("ib_b=0.030000", "ib_b=1"),
  );
  await expect(status).toContainText("blue.milk");
  const canvas = page.locator("canvas");
  await page.addStyleTag({ content: "canvas{width:640px;height:400px}" });
  await page.getByRole("button", { name: "Step", exact: true }).click();
  const img = PNG.sync.read(await canvas.screenshot()),
    idx = 4 * (img.width * 3 + 300);
  expect(img.data[idx + 2]!).toBeGreaterThan(img.data[idx]! + 70);
  await setMilk("unsupported.milk", milk + "comp_1=arbitrary");
  await expect(status).toContainText("comp_1");
  await audio.setInputFiles(new URL("./fixtures/left-tone.mp3", import.meta.url).pathname);
  await expect(status).toContainText("left-tone.mp3 ready");
  await expect(page.locator("header")).toContainText("blue.milk / left-tone.mp3");
  const level = page.getByRole("slider", { name: "Level", exact: true });
  await level.press("Home");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // The playhead advances through the tone while the output is muted.
  await expect.poll(() => page.evaluate(() => window.mlekoGraph.stats().tick)).toBeGreaterThan(37);
  expect(await page.evaluate(() => Reflect.get(window, "lastWave"))).toEqual([0, 0]);
  await level.press("End");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const [left, right] = Reflect.get(window, "lastWave") as [number, number];
        return left > 0.25 && right < 0.005;
      }),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const tick = await page.evaluate(() => window.mlekoGraph.stats().tick);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(tick);
  await audio.setInputFiles({
    name: "bad.mp3",
    mimeType: "audio/mpeg",
    buffer: Buffer.from("broken"),
  });
  await expect(status).toHaveText(/^bad\.mp3 · /);
  // The disc slot says the new track failed, and keeps the one the deck still plays.
  await expect(audio).toHaveAttribute(
    "aria-description",
    /^Failed: bad\.mp3: .+\. Still holds left-tone$/,
  );
  await expect(page.locator("label", { has: audio }).locator('[data-part="edge"]')).toHaveAttribute(
    "data-held",
    "",
  );
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(status).toContainText("Playing left-tone.mp3");
  await expect(status).toContainText("Finished left-tone.mp3");
  await page.getByRole("button", { name: "Close session" }).click();
  await expect(status).toHaveText("Session closed");
});

test("a paused cue updates the transport and a delayed scratch reaches the picture", async ({
  page,
}) => {
  await page.addInitScript(() => {
    AudioContext.prototype.getOutputTimestamp = function () {
      return {
        contextTime: Math.max(0, this.currentTime - 0.45),
        performanceTime: performance.now(),
      };
    };
  });
  await page.goto("/?probe&clock=manual");
  await page
    .getByLabel("MP3 audio")
    .setInputFiles(new URL("./fixtures/left-tone.mp3", import.meta.url).pathname);
  await expect(page.getByRole("status")).toContainText("left-tone.mp3 ready");
  const cue = page.getByRole("slider", { name: "Track position", exact: true });
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await expect(cue).toHaveAttribute("aria-valuenow", "1");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(cue).toHaveAttribute("aria-valuenow", "0");

  // Allow the selected midpoint to reach the simulated output before nudging the record.
  await cue.click();
  await page.waitForTimeout(600);
  await page.getByRole("spinbutton", { name: "Scrub" }).press("ArrowRight");
  await page.waitForTimeout(300);
  const early = await page.evaluate(() => window.mlekoGraph.stats().tick);
  await expect
    .poll(() => page.evaluate(() => window.mlekoGraph.stats().tick))
    .toBeGreaterThan(early + 2);
  expect(await page.evaluate(() => window.mlekoGraph.stats().running)).toBe(false);
});

test("a newer track owns playback if an earlier file read finishes later", async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      if (this.name === "slow.mp3")
        await new Promise<void>((resolve) => Object.assign(window, { finishAudioRead: resolve }));
      return read.call(this);
    };
  });
  await page.goto("/?clock=manual");
  const audio = page.getByLabel("MP3 audio");
  const buffer = readFileSync(new URL("./fixtures/left-tone.mp3", import.meta.url));
  await audio.setInputFiles({ name: "slow.mp3", mimeType: "audio/mpeg", buffer });
  await page.waitForFunction(() => typeof Reflect.get(window, "finishAudioRead") === "function");
  await audio.setInputFiles({ name: "current.mp3", mimeType: "audio/mpeg", buffer });
  await expect(page.getByRole("status")).toContainText("current.mp3 ready");
  await page.evaluate(() => Reflect.get(window, "finishAudioRead")());
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Finished current.mp3 · Play to replay");
  await expect(page.locator("header")).toContainText("current.mp3");
});

test("retains the latest preset while an earlier file read is pending", async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      if (this.name === "slow.milk")
        await new Promise<void>((resolve) => Object.assign(window, { finishRead: resolve }));
      return read.call(this);
    };
  });
  await page.goto("/?clock=manual");
  const input = page.getByLabel("MilkDrop preset");
  for (const name of ["slow.milk", "latest.milk"]) {
    const file = { name, mimeType: "text/plain", buffer: Buffer.from(milk) };
    if (name === "latest.milk") await page.locator("canvas").drop({ files: file });
    else await input.setInputFiles(file);
    if (name === "slow.milk")
      await page.waitForFunction(() => typeof Reflect.get(window, "finishRead") === "function");
  }
  await expect(page.getByRole("status")).toHaveText("Loaded latest.milk");
  await page.evaluate(() => Reflect.get(window, "finishRead")());
  await page.waitForTimeout(60);
  await expect(page.locator("header")).toContainText("latest.milk");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Example .milk" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("first-light.milk");
  expect(readFileSync((await file.path())!, "utf8")).toBe(milk);
});

test("drops a preset on the visualiser and keeps it active after an unsupported drop on the controls", async ({
  page,
}) => {
  await page.goto("/?clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  // Over the page, the page offers to take a preset; the Player's panel takes its own drops.
  async function drop(selector: string, files: [string, string][], hint = true) {
    const target = page.locator(selector);
    const offer = page.getByText("Drop to load preset", { exact: true });
    const data = await page.evaluateHandle((files) => {
      const data = new DataTransfer();
      for (const [name, source] of files) data.items.add(new File([source], name));
      return data;
    }, files);
    try {
      await target.dispatchEvent("dragenter", { dataTransfer: data });
      if (hint) {
        await expect(offer).toBeVisible();
        await expect(offer).toHaveCSS("pointer-events", "none");
        await expect(offer).toHaveCSS("position", "fixed");
        await expect(offer).toHaveCSS("inset", "8px");
        await expect(offer).toHaveCSS("border", "2px dashed rgb(232, 173, 118)");
      } else await expect(offer).toHaveCount(0);
      const cancelled = await target.evaluate(
        (el, data) =>
          !el.dispatchEvent(
            new DragEvent("dragover", { dataTransfer: data, bubbles: true, cancelable: true }),
          ),
        data,
      );
      expect(cancelled).toBe(true);
      await target.dispatchEvent("drop", { dataTransfer: data });
      await expect(page.getByText("Drop to load preset", { exact: true })).toHaveCount(0);
    } finally {
      await data.dispose();
    }
  }
  await drop("canvas", [["from-finder.MILK", milk]]);
  await expect(status).toHaveText("Loaded from-finder.MILK");
  await drop(
    '#controls button[aria-label="Pause"]',
    [["unsupported.milk", milk + "comp_1=custom"]],
    false,
  );
  await expect(status).toContainText("comp_1");
  await drop("header", [
    ["one.milk", milk],
    ["two.milk", milk],
  ]);
  await expect(status).toContainText("one .milk");
  await expect(page.locator("header")).toContainText("from-finder.MILK");
});

test("takes a track dropped on the Player's disc slot as its track, and a preset on its port", async ({
  page,
}) => {
  // Every status the page shows, so a drop taken twice cannot hide behind a later one.
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const status = document.querySelector("#status");
      if (status) seen.push(status.textContent ?? "");
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto("/?clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const slot = (label: string) => page.locator("label", { has: page.getByLabel(label) });
  const drop = (label: string, name: string, bytes: number[]) =>
    slot(label).evaluate(
      (target, [name, bytes]) => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], name));
        for (const type of ["dragenter", "dragover", "drop"])
          target.dispatchEvent(
            new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
          );
      },
      [name, bytes] as const,
    );
  const tone = [...readFileSync(new URL("./fixtures/left-tone.mp3", import.meta.url))];
  await drop("MP3 audio", "left-tone.mp3", tone);
  await expect(status).toHaveText("left-tone.mp3 ready · Press Play");
  await expect(slot("MP3 audio")).toHaveAttribute("data-state", "Loaded");
  await drop("MilkDrop preset", "dropped.milk", [...Buffer.from(milk)]);
  await expect(status).toHaveText("Loaded dropped.milk");
  await expect(slot("MilkDrop preset")).toHaveAttribute("title", "dropped");
  // Each file went to its own slot alone: the page never tried the track as a preset.
  const seen: string[] = await page.evaluate(() => Reflect.get(window, "seen"));
  expect(seen.filter((text) => text.includes(".milk preset"))).toEqual([]);
});

test("a refused preset lights its port red over the preset still playing, in the Player and on the desk", async ({
  page,
}) => {
  await page.goto("/?clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const slot = (label: string) => page.locator("label", { has: page.getByLabel(label) });
  const notes = { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a preset") };
  const port = slot("MilkDrop preset");
  await expect(port).toHaveAttribute("data-state", "Loaded");
  const playing = (await port.getAttribute("title")) ?? "";
  await page.getByLabel("MilkDrop preset").setInputFiles(notes);
  await expect(status).toHaveText("notes.txt · Choose a .milk preset");
  await expect(port).toHaveAttribute("data-state", "Failed");
  await expect(port).toHaveAttribute("title", "notes.txt: Choose a .milk preset");
  await expect(port.locator('[data-part="cartridge"]')).toHaveText(playing);
  // A few seconds on, the lamp goes back to the preset still playing.
  await expect(port).toHaveAttribute("data-state", "Loaded", { timeout: 6000 });
  // The next preset in puts the port right at once, well before the refusal's time is up.
  await page.getByLabel("MilkDrop preset").setInputFiles(notes);
  await expect(port).toHaveAttribute("data-state", "Failed");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles({ name: "good.milk", mimeType: "text/plain", buffer: Buffer.from(milk) });
  await expect(status).toHaveText("Loaded good.milk");
  await expect(port).toHaveAttribute("data-state", "Loaded", { timeout: 1500 });
  // On the desk, a refusal shows on the port of the deck it was meant for.
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(status).toHaveText("DJ Program ready");
  await page.getByLabel("Load preset for deck B").setInputFiles(notes);
  await expect(slot("Load preset for deck B")).toHaveAttribute("data-state", "Failed");
  await expect(slot("Load preset for deck A")).toHaveAttribute("data-state", "Loaded");
});

test("a preset that takes a while seats its cartridge in the port until it is in, in the Player and on the desk", async ({
  page,
}) => {
  // Reads of these files wait until the test lets them finish.
  await page.addInitScript(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      if (this.name.startsWith("slow"))
        await new Promise<void>((resolve) => Object.assign(window, { finishRead: resolve }));
      return read.call(this);
    };
  });
  await page.goto("/?clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const slot = (label: string) => page.locator("label", { has: page.getByLabel(label) });
  const hold = async (label: string, name: string) => {
    await page
      .getByLabel(label)
      .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(milk) });
    await page.waitForFunction(() => typeof Reflect.get(window, "finishRead") === "function");
  };
  const release = () =>
    page.evaluate(() => {
      const finish = Reflect.get(window, "finishRead");
      Reflect.deleteProperty(window, "finishRead");
      finish();
    });
  const port = slot("MilkDrop preset");
  await hold("MilkDrop preset", "slow.milk");
  await expect(port).toHaveAttribute("data-state", "Reading");
  // The cartridge going in carries its own name, as the Player prints preset names.
  await expect(port.locator('[data-part="cartridge"]')).toHaveText("slow");
  await expect(page.getByLabel("MilkDrop preset")).toHaveAttribute(
    "aria-description",
    "Reading slow: reading",
  );
  await release();
  await expect(status).toHaveText("Loaded slow.milk");
  await expect(port).toHaveAttribute("data-state", "Loaded");
  await expect(port).toHaveAttribute("title", "slow");
  // On the desk, only the port of the deck the preset is going into shows it.
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(status).toHaveText("DJ Program ready");
  await hold("Load preset for deck B", "slow-b.milk");
  await expect(slot("Load preset for deck B")).toHaveAttribute("data-state", "Reading");
  await expect(slot("Load preset for deck A")).toHaveAttribute("data-state", "Loaded");
  await expect(slot("Load preset for deck B").locator('[data-part="cartridge"]')).toHaveText(
    "slow-b.milk",
  );
  await release();
  await expect(status).toHaveText("Loaded slow-b.milk");
  await expect(slot("Load preset for deck B")).toHaveAttribute("data-state", "Loaded");
});

// The display says each track's way to the speakers: its own rate and depth, and whether it
// reaches the device as it is or resampled to the device's rate
// (docs/adr/0033-audio-at-the-devices-rate.md, step 4).
test("says on the display whether a track is played as it is or resampled, and to what", async ({
  page,
}) => {
  await page.goto("/");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await expect(page.getByRole("img", { name: "Signal path: no track" })).toBeAttached();
  const device = await page.evaluate(() => new AudioContext().sampleRate);
  const kilohertz = (rate: number) => `${Number((rate / 1000).toFixed(1))}`;
  const path = (rate: number, depth: string) =>
    rate === device
      ? `Signal path: ${kilohertz(rate)} kHz, ${depth}, played as is`
      : `Signal path: ${kilohertz(rate)} kHz, ${depth}, resampled to ${kilohertz(device)} kHz`;
  const audio = page.getByLabel("MP3 audio");
  for (const [name, rate, depth] of [
    ["chain-44100.flac", 44100, "16-bit"],
    ["chain-48000.flac", 48000, "16-bit"],
    ["chain-44100.mp3", 44100, "MP3"],
  ] as const) {
    await audio.setInputFiles(new URL(`./fixtures/${name}`, import.meta.url).pathname);
    await expect(status).toContainText(`${name} ready`);
    await expect(page.getByRole("img", { name: path(rate, depth) })).toBeAttached();
  }
});

// The output device can change during a session, as headphones plugged in, and run at
// another rate than the Player opened its audio at. The browser then resamples everything
// to it, and the display says so; back at the Player's rate, it says nothing more
// (docs/adr/0033-audio-at-the-devices-rate.md). A context made after the test names a
// rate is given that rate, as one made after a real change is given the new device's.
test("says on the display when the browser resamples to an output device changed mid-session", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const Opened = window.AudioContext;
    window.AudioContext = class extends Opened {
      constructor(options?: AudioContextOptions) {
        const rate = (window as { deviceRate?: number }).deviceRate;
        super(rate === undefined ? options : { ...options, sampleRate: rate });
      }
    };
  });
  await page.goto("/");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const device = await page.evaluate(() => new AudioContext().sampleRate);
  const name = device === 44100 ? "chain-44100.flac" : "chain-48000.flac";
  const own = device === 44100 ? "44.1" : "48";
  const [other, otherSaid] = device === 44100 ? [48000, "48"] : [44100, "44.1"];
  await page
    .getByLabel("MP3 audio")
    .setInputFiles(new URL(`./fixtures/${name}`, import.meta.url).pathname);
  await expect(status).toContainText(`${name} ready`);
  const changeTo = (rate: number) =>
    page.evaluate((rate) => {
      (window as { deviceRate?: number }).deviceRate = rate;
      navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
    }, rate);
  const asIs = `Signal path: ${own} kHz, 16-bit, played as is`;
  await expect(page.getByRole("img", { name: asIs })).toBeAttached();
  await changeTo(other);
  await expect(
    page.getByRole("img", {
      name: `Signal path: ${own} kHz, 16-bit, played at ${own} kHz, resampled by the browser to ${otherSaid} kHz`,
    }),
  ).toBeAttached();
  await changeTo(device);
  await expect(page.getByRole("img", { name: asIs })).toBeAttached();
});
