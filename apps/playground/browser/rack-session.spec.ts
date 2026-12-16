import { expect, test, type Page } from "@playwright/test";
import { PNG } from "pngjs";

// The Rack view in the running session: deck A is its Track, and plays on across views.

const tone = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;

// The patch and module lists are in a drawer, opened from its key beside the status line.
// The session moves the focus a frame after the drawer opens or shuts: into it, and back
// to its key. Each waits for that, so a key pressed next goes where the test put the
// focus, and not to wherever the session moved it in between.
const openLists = async (page: Page) => {
  await page.locator("[data-lists-key] button").click();
  await expect(page.locator("[data-drawer][data-drawer-open]")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
};
const shutLists = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-drawer][data-drawer-open]")).toHaveCount(0);
  await expect(page.locator("[data-lists-key] button")).toBeFocused();
};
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

// The page's own message line. It is put away while the Rack is shown, where the rack's
// status line says what it says; it is still written, and read here.
const said = (page: Page) => page.locator("#status");
const tap = (page: Page) =>
  page.evaluate(() => Reflect.get(window, "tap")() as { longestMs: number; heard: number });
const view = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const rackPosition = (page: Page) =>
  page
    .locator('[data-rack-module="track"]')
    .getByRole("slider", { name: "Track position" })
    .getAttribute("aria-valuetext");

async function playTone(page: Page, address = "/") {
  await page.addInitScript(steadyToneAndTap);
  await page.goto(address);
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

const green = (text = "ret=float3(0,1,0);") =>
  [
    "MILKDROP_PRESET_VERSION=201",
    "PSVERSION_COMP=2",
    "[preset00]",
    "fWaveAlpha=0",
    "comp_1=`shader_body { " + text + " }",
  ].join("\n");
async function centre(page: Page, screen: string) {
  const image = PNG.sync.read(
    await page.locator(`canvas[aria-label="${screen} picture"]`).screenshot(),
  );
  const i = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
}
// A file let go over a module, as the browser delivers one dragged from the desktop.
async function drop(page: Page, module: string, name: string, text: string) {
  const transfer = await page.evaluateHandle(
    ([name, text]) => {
      const data = new DataTransfer();
      data.items.add(new File([text], name));
      return data;
    },
    [name, text] as const,
  );
  const target = page.locator(`[data-rack-module="${module}"] [data-units]`).first();
  for (const type of ["dragenter", "dragover", "drop"])
    await target.dispatchEvent(type, { dataTransfer: transfer });
}

test("takes a dropped preset on a Milk and a dropped track on the Track, and refuses the wrong kind", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(steadyToneAndTap);
  await page.goto("/");
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  const rackSaid = page.locator("[data-rack-status] [role=status]");

  // Milk C shows on Monitor 2.
  await drop(page, "milk-c", "green.milk", green());
  await expect(said(page)).toHaveText("Milk C loaded green.milk");
  await expect(page.getByTitle("green.milk").first()).toBeVisible();
  await expect.poll(() => centre(page, "Monitor 2")).toEqual([0, 255, 0]);

  // A preset on the Track, or a track on a Milk, is refused there and loads nothing.
  await drop(page, "track", "green.milk", green());
  await expect(rackSaid).toHaveText("Track takes an MP3. green.milk is not one.");
  await drop(page, "milk-c", "song.mp3", "x");
  await expect(rackSaid).toHaveText("Milk C takes a .milk preset. song.mp3 is not one.");

  // An MP3 on the Track is deck A's, and the Player has it too.
  await drop(page, "track", "dropped.mp3", "x");
  await expect(said(page)).toContainText("dropped.mp3 ready");
  await expect(page.locator('[data-rack-module="track"]')).toContainText("dropped");
  expect(errors).toEqual([]);
});

test("a preset that fails leaves its Milk playing the last, and says why", async ({ page }) => {
  await page.goto("/");
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  const chooser = page.getByLabel("Load a preset into Milk C");
  await chooser.setInputFiles({
    name: "green.milk",
    mimeType: "text/plain",
    buffer: Buffer.from(green()),
  });
  await expect.poll(() => centre(page, "Monitor 2")).toEqual([0, 255, 0]);
  await chooser.setInputFiles({
    name: "broken.milk",
    mimeType: "text/plain",
    buffer: Buffer.from(green("ret=missing_function(uv);")),
  });
  await expect(said(page)).toContainText("Milk C · broken.milk ·");
  // Once the refusal has shown, the slot names the preset still playing, as the picture does.
  await expect(page.getByTitle("green.milk").first()).toBeVisible();
  await expect.poll(() => centre(page, "Monitor 2")).toEqual([0, 255, 0]);
  // A file too large for a preset is refused before it is read.
  await chooser.setInputFiles({
    name: "huge.milk",
    mimeType: "text/plain",
    buffer: Buffer.alloc(257 * 1024, 32),
  });
  await expect(said(page)).toHaveText("Milk C · huge.milk · Preset exceeds 256 KiB");
  await expect.poll(() => centre(page, "Monitor 2")).toEqual([0, 255, 0]);
});

test("repatching during playback leaves no gap at the tap", async ({ page }) => {
  await playTone(page);
  await page.evaluate(() => Reflect.get(window, "startTap")());
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  // Main, then a monitor, each taken from one Milk and given back to its default.
  for (const [from, to] of [
    ["milk-c-out", "main-in"],
    ["milk-b-out", "monitor-1-in"],
    ["milk-a-out", "monitor-2-in"],
  ]) {
    await page.locator(`[data-port="${from}"]`).focus();
    await page.keyboard.press("Enter");
    await page.locator(`[data-port="${to}"]`).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
  }
  await openLists(page);
  const unpatch = page.getByRole("button", { name: /^Unpatch / });
  await expect(unpatch).toHaveCount(3);
  while ((await unpatch.count()) > 0) await unpatch.first().click();
  await page.waitForTimeout(250);
  const reading = await tap(page);
  expect(reading.heard).toBeGreaterThan(48000);
  expect(reading.longestMs).toBeLessThan(20);
});

// Every track decodes to a click of 1 kHz each half second, so the analyser finds 120 bpm.
function clicksAt120() {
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
        data[i] =
          (i % (rate / 2)) / rate < 0.05 ? 0.6 * Math.sin((2 * Math.PI * 1000 * i) / rate) : 0;
    }
    return buffer;
  };
}

interface RackStats {
  readonly fade: { readonly source: string; readonly amount: number };
  readonly beat: { readonly lit: boolean };
  readonly awake: ReadonlyArray<string>;
  readonly hears: Readonly<Record<"A" | "B" | "C", string>>;
  readonly heard: Readonly<Record<"A" | "B" | "C", number>>;
  readonly disco: boolean;
  readonly width: number;
  readonly height: number;
  readonly steps: Readonly<Record<"A" | "B" | "C", number>>;
  readonly drawn: Readonly<Record<"Main" | "Monitor 1" | "Monitor 2", number>>;
  readonly tubes: ReadonlyArray<string>;
}
const rackStats = (page: Page) =>
  page.evaluate(() => Reflect.get(window, "mlekoRackSession").stats() as RackStats);

test("the Beat follows deck A's beat: patched into the fade, Main swings while it plays", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(clicksAt120);
  await page.goto("/?probe");
  await page.getByLabel("MP3 audio").setInputFiles(tone);
  await expect(said(page)).toContainText("ready");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(said(page)).toContainText("Playing");
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  const beat = page.locator('[data-rack-module="beat"]');
  await expect(beat.getByRole("img", { name: "On the beat" })).toHaveCount(1);
  // Pulse, from the Beat into the Mix's fade, by keyboard.
  await beat.getByRole("slider", { name: "Shape" }).focus();
  await page.keyboard.press("ArrowUp");
  await page.getByRole("button", { name: "Beat out" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Mix fade in" }).focus();
  await page.keyboard.press("Enter");
  // Playing, the fade goes all the way to B and back to A, and the lamp blinks. Each
  // look is one sample of a pulse two beats a second, and a busy machine looks seldom:
  // it may be many looks before one lands on each end, so the looking is given time.
  const seen = { amounts: new Set<number>(), lit: new Set<boolean>() };
  await expect
    .poll(
      async () => {
        const stats = await rackStats(page);
        seen.amounts.add(stats.fade.amount);
        seen.lit.add(stats.beat.lit);
        return seen.amounts.has(0) && seen.amounts.has(1) && seen.lit.size === 2;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  // Paused, the heard time stops, and so does the fade.
  await page.locator('[data-rack-module="track"]').getByRole("button", { name: "Pause" }).click();
  await expect(said(page)).toContainText("Paused");
  await page.waitForTimeout(300);
  const held = (await rackStats(page)).fade.amount;
  await page.waitForTimeout(600);
  expect((await rackStats(page)).fade.amount).toBe(held);
  // Away to the Player and back, the patch and the Beat's settings are as they were.
  await view(page, "Player");
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  await expect(page.locator('[data-cable="beat-out>mix-fade-in"]')).toHaveCount(1);
  await expect(beat.getByRole("slider", { name: "Shape" })).toHaveAttribute(
    "aria-valuetext",
    "Pulse",
  );
  expect((await rackStats(page)).fade.source).toBe("Beat");
  expect(errors).toEqual([]);
});

test("a steady tone has no beat: the Beat says so, and patched in, it leaves the fade at the fader", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await playTone(page, "/?probe");
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
  const beat = page.locator('[data-rack-module="beat"]');
  await expect(beat.getByRole("img", { name: "No beat" })).toHaveCount(1);
  await expect(beat).toContainText("No beat");
  await page.getByRole("button", { name: "Beat out" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Mix fade in" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await rackStats(page)).fade.source).toBe("Beat");
  // Playing on, the fade holds at the fader's centre, frame after frame.
  for (let look = 0; look < 5; look++) {
    expect((await rackStats(page)).fade.amount).toBe(0.5);
    await page.waitForTimeout(150);
  }
  expect(errors).toEqual([]);
});

const rackSaid = (page: Page) => page.locator("[data-rack-status] [role=status]");
const blendKnob = (page: Page) =>
  page.locator('[data-rack-module="mix"]').getByRole("slider", { name: "Blend" });
const fadeCable = (page: Page) => page.locator('[data-cable="beat-out>mix-fade-in"]');
const patchBeatIntoFade = async (page: Page) => {
  await page.getByRole("button", { name: "Beat out" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Mix fade in" }).focus();
  await page.keyboard.press("Enter");
};
const openRack = async (page: Page) => {
  await view(page, "Rack");
  await expect(said(page)).toHaveText("Rack ready");
};

// The page keeps a margin round every view, and the Rack's view one of its own. On the
// narrowest phones both go to the rack, which is hardware and has a least size.
test("the rack is as wide on a phone 320 wide as on one 360 wide, and nothing scrolls sideways", async ({
  page,
}) => {
  await page.goto("/");
  await openRack(page);
  // The rack fits its unit to its new width a frame after the window changes, so each
  // measure is asked for until it settles.
  const measured = async (width: number) => {
    await page.setViewportSize({ width, height: 800 });
    return page.evaluate(() => {
      const rack = document.querySelector("[data-rack]")!.getBoundingClientRect();
      const root = document.documentElement;
      return {
        rack: Math.round(rack.width),
        left: Math.round(rack.left),
        right: Math.round(root.clientWidth - rack.right),
        scrolls: root.scrollWidth > root.clientWidth,
      };
    });
  };
  await expect
    .poll(() => measured(390))
    .toEqual({ rack: 342, left: 24, right: 24, scrolls: false });
  await expect
    .poll(() => measured(360))
    .toEqual({ rack: 312, left: 24, right: 24, scrolls: false });
  await expect
    .poll(() => measured(340))
    .toEqual({ rack: 312, left: 14, right: 14, scrolls: false });
  await expect.poll(() => measured(320)).toEqual({ rack: 312, left: 4, right: 4, scrolls: false });
});

test("keeps the rack between visits: its cables, knobs and dropped presets, until Reset", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(steadyToneAndTap);
  await page.goto("/");
  await openRack(page);
  await patchBeatIntoFade(page);
  await blendKnob(page).focus();
  await page.keyboard.press("ArrowUp");
  await drop(page, "milk-c", "green.milk", green());
  await expect(said(page)).toHaveText("Milk C loaded green.milk");
  // Kept a moment after the last change.
  await page.waitForTimeout(500);

  await page.reload();
  await openRack(page);
  await expect(rackSaid(page)).toHaveText("Restored the rack as it was left.");
  await expect(fadeCable(page)).toHaveCount(1);
  await expect(blendKnob(page)).toHaveAttribute("aria-valuetext", "Add");
  await expect(page.getByTitle("green.milk").first()).toBeVisible();
  await expect.poll(() => centre(page, "Monitor 2")).toEqual([0, 255, 0]);

  // Reopen the same patch as saved by an older version. Reset must then
  // override the old patch, even while its original entry is still present.
  await page.evaluate(() => {
    const rack = localStorage.getItem("mleko/rack");
    if (!rack) throw new Error("Expected a saved rack");
    localStorage.setItem("widmo/rack", rack);
    localStorage.removeItem("mleko/rack");
  });
  await page.reload();
  await openRack(page);
  await expect(fadeCable(page)).toHaveCount(1);
  await expect(page.getByTitle("green.milk").first()).toBeVisible();

  // Reset: a fresh rack, with the default presets, and that is what is kept.
  await openLists(page);
  await page.getByRole("button", { name: "Reset rack" }).click();
  await expect(rackSaid(page)).toHaveText(
    "Reset the rack: every module in its first place, nothing patched.",
  );
  await expect(fadeCable(page)).toHaveCount(0);
  await expect(blendKnob(page)).toHaveAttribute("aria-valuetext", "Fade");
  await expect.poll(() => centre(page, "Monitor 2")).not.toEqual([0, 255, 0]);
  await page.waitForTimeout(500);
  await page.reload();
  await openRack(page);
  await expect(fadeCable(page)).toHaveCount(0);
  await expect(page.getByTitle("green.milk")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("storage that refuses never stops the rack, and the status says it is not kept", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(steadyToneAndTap);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Storage is full", "QuotaExceededError");
    };
  });
  await page.goto("/");
  await openRack(page);
  await patchBeatIntoFade(page);
  await expect(fadeCable(page)).toHaveCount(1);
  await expect(said(page)).toHaveText("The rack is not kept between visits · storage refused it");
  expect(errors).toEqual([]);
});

test("a kept rack that is no rack gives a fresh one, and one partly wrong is mended", async ({
  page,
}) => {
  await page.addInitScript(steadyToneAndTap);
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("mleko/rack", "{not a rack"));
  await page.reload();
  await openRack(page);
  await expect(rackSaid(page)).toHaveText(
    "The kept rack could not be read, so this is a fresh one.",
  );
  await expect(page.locator("[data-cable]")).toHaveCount(0);

  await page.evaluate(() =>
    localStorage.setItem(
      "mleko/rack",
      JSON.stringify({
        version: 1,
        rows: [
          ["track", "mix", "outputs"],
          ["milk-a", "milk-b", "milk-c", "beat"],
        ],
        cables: [
          { from: "beat-out", to: "mix-fade-in" },
          { from: "beat-out", to: "milk-a-in" },
        ],
        mix: 2,
        blend: "Screen",
        presets: { B: { name: "huge.milk", text: null } },
      }),
    ),
  );
  await page.reload();
  await openRack(page);
  await expect(rackSaid(page)).toHaveText(
    "Restored the rack, but not 1 cable, the Mix's fader, the Mix's fade depth, the Beat's rate, the Beat's shape, Milk B's huge.milk, too large to keep.",
  );
  await expect(fadeCable(page)).toHaveCount(1);
  await expect(blendKnob(page)).toHaveAttribute("aria-valuetext", "Screen");
});

test("takes a Milk out of the rack and puts it back, by keyboard, and keeps it out between visits", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(steadyToneAndTap);
  await page.goto("/?probe");
  await openRack(page);
  const milkB = page.locator('[data-rack-module="milk-b"]');
  await expect(milkB).toHaveCount(1);
  await expect.poll(async () => (await rackStats(page)).awake).toEqual(["A", "B", "C"]);

  // Milk B out: its default into the Mix goes with it, so it sleeps, and Main shows only A.
  await openLists(page);
  await page.getByRole("button", { name: "Remove Milk B" }).focus();
  await page.keyboard.press("Enter");
  await expect(rackSaid(page)).toHaveText("Removed Milk B.");
  await expect(milkB).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Milk B picture out" })).toHaveCount(0);
  await expect.poll(async () => (await rackStats(page)).awake).toEqual(["A", "C"]);
  // The fixed modules have no button to take them out.
  await expect(page.getByRole("button", { name: "Remove Mix" })).toHaveCount(0);

  await page.waitForTimeout(500);
  await page.reload();
  await openRack(page);
  await expect(milkB).toHaveCount(0);
  await expect.poll(async () => (await rackStats(page)).awake).toEqual(["A", "C"]);

  // Put back, it comes in where there is room, unpatched, and its default is in force again.
  await openLists(page);
  await page.getByRole("button", { name: "Add Milk B" }).focus();
  await page.keyboard.press("Enter");
  await expect(rackSaid(page)).toHaveText("Added Milk B.");
  await expect(milkB).toHaveCount(1);
  await expect.poll(async () => (await rackStats(page)).awake).toEqual(["A", "B", "C"]);
  expect(errors).toEqual([]);
});

// A tone in place of an audio interface, as the Player's line-in tests have it, counting
// how often the input is opened and let go of.
function fakeLineIn() {
  const counts = { opens: 0, stops: 0 };
  Object.assign(window, { lineCounts: counts });
  navigator.mediaDevices.getUserMedia = async () => {
    counts.opens++;
    const context = new AudioContext();
    const tone = context.createOscillator();
    const out = context.createMediaStreamDestination();
    tone.frequency.value = 440;
    tone.connect(out);
    tone.start();
    for (const track of out.stream.getAudioTracks()) {
      const stop = track.stop.bind(track);
      track.stop = () => {
        counts.stops++;
        stop();
      };
    }
    return out.stream;
  };
}
const lineCounts = (page: Page) =>
  page.evaluate(() => Reflect.get(window, "lineCounts") as { opens: number; stops: number });
const lineLamp = (page: Page) => page.locator('[data-rack-module="line"]').getByRole("img").first();
const press = async (page: Page, name: string) => {
  await page.getByRole("button", { name, exact: true }).focus();
  await page.keyboard.press("Enter");
};
// Milk C out, the Line in in its place, and patched into Milk A.
const lineIntoMilkA = async (page: Page) => {
  await openLists(page);
  await press(page, "Remove Milk C");
  await press(page, "Add Line in");
  await expect(page.locator('[data-rack-module="line"]')).toHaveCount(1);
  await shutLists(page);
  await press(page, "Line in out");
  await press(page, "Milk A audio in, taking Track out by default");
};

test("a Line in patched into a Milk opens the input once, shared with the Player's jack", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(fakeLineIn);
  await page.goto("/?probe");
  await openRack(page);
  // Not in a fresh rack, whose rows are full.
  await expect(page.locator('[data-rack-module="line"]')).toHaveCount(0);
  await lineIntoMilkA(page);
  await expect(lineLamp(page)).toHaveAttribute("aria-label", /^Listening to .*, on$/);
  await expect(said(page)).toHaveText(/^Line in · listening to /);
  // Milk A hears the line, and Milk C, out of the rack, nothing; with no track loaded,
  // Milk B hears silence.
  await expect.poll(async () => (await rackStats(page)).heard.A).toBeGreaterThan(0.1);
  expect((await rackStats(page)).hears).toEqual({ A: "Line", B: "Track", C: "Nothing" });
  expect((await rackStats(page)).heard.B).toBe(0);
  expect((await lineCounts(page)).opens).toBe(1);

  // The Player's jack joins the open input, and pulling it leaves the Rack's held.
  await view(page, "Player");
  const jack = page.getByRole("switch", { name: /^Line in/ });
  await jack.click();
  await expect(said(page)).toHaveText(/^Listening to /);
  await jack.click();
  await expect(said(page)).toHaveText("Line in unplugged");
  expect(await lineCounts(page)).toMatchObject({ opens: 1, stops: 0 });

  // Unpatched, nothing holds it, and it is let go of.
  await view(page, "Rack");
  await openLists(page);
  await page.getByRole("button", { name: "Unpatch Line in out from Milk A audio in" }).click();
  await expect.poll(async () => (await lineCounts(page)).stops).toBe(1);
  await expect(lineLamp(page)).toHaveAttribute("aria-label", "Line in is not patched, off");
  expect(errors).toEqual([]);
});

test("a refused Line in keeps its cable, and says why in the Player's words", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Permission denied", "NotAllowedError");
    };
  });
  await page.goto("/");
  await openRack(page);
  await lineIntoMilkA(page);
  const refusal = "Line in refused · allow this page to use the microphone";
  await expect(said(page)).toHaveText(refusal);
  await expect(lineLamp(page)).toHaveAttribute("aria-label", `${refusal}, off`);
  await expect(page.locator('[data-rack-module="line"]')).toContainText("No input");
  await expect(page.locator('[data-cable="line-out>milk-a-in"]')).toHaveCount(1);
});

const discoKey = (page: Page) => page.locator("[data-disco-enter] button");
const mainGlass = (page: Page) => page.locator('[data-screen="Main"]');
const discoDock = (page: Page) => page.getByRole("region", { name: "Disco controls" });
// How far each screen and Milk C get in a while: in Disco, the monitors and C stand still.
const progress = async (page: Page) => {
  const before = await rackStats(page);
  await page.waitForTimeout(400);
  const after = await rackStats(page);
  return {
    main: after.drawn.Main - before.drawn.Main,
    monitors:
      after.drawn["Monitor 1"] -
      before.drawn["Monitor 1"] +
      after.drawn["Monitor 2"] -
      before.drawn["Monitor 2"],
    milkC: after.steps.C - before.steps.C,
  };
};

test("Disco puts Main on the whole screen, sleeps the monitors, and H and Escape work", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?probe");
  await openRack(page);
  expect((await progress(page)).monitors).toBeGreaterThan(0);

  await discoKey(page).click();
  await expect(page.getByRole("button", { name: "Hide controls" })).toBeFocused();
  await expect(discoDock(page)).toBeVisible();
  await expect(mainGlass(page)).toHaveAttribute("data-disco", "Shown");
  await expect
    .poll(async () => mainGlass(page).boundingBox())
    .toMatchObject({ x: 0, y: 0, width: 1280, height: 800 });
  // Main draws at the whole screen's size, and only it: Milk C reaches only Monitor 2.
  await expect.poll(async () => (await rackStats(page)).disco).toBe(true);
  const scale = await page.evaluate(() => devicePixelRatio);
  await expect.poll(async () => (await rackStats(page)).width).toBe(Math.round(1280 * scale));
  expect((await rackStats(page)).awake).toEqual(["A", "B"]);
  const sleeping = await progress(page);
  expect(sleeping.main).toBeGreaterThan(0);
  expect(sleeping.monitors).toBe(0);
  expect(sleeping.milkC).toBe(0);
  // The Rack behind it is put away, so its controls are not there twice.
  await expect(page.getByRole("slider", { name: "Mix" })).toHaveCount(1);

  // The dock's fader is the Mix's own.
  await page.getByRole("slider", { name: "Mix" }).focus();
  await page.keyboard.press("End");

  await page.keyboard.press("h");
  await expect(discoDock(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show controls" })).toBeVisible();
  await page.keyboard.press("H");
  await expect(discoDock(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(mainGlass(page)).toHaveAttribute("data-disco", "Off");
  await expect(discoKey(page)).toBeFocused();
  await expect.poll(async () => (await rackStats(page)).awake).toEqual(["A", "B", "C"]);
  expect((await progress(page)).monitors).toBeGreaterThan(0);
  // The fader moved in Disco is where the Mix's is now.
  await expect(
    page.locator('[data-rack-module="mix"]').getByRole("slider", { name: "Mix" }),
  ).toHaveAttribute("aria-valuetext", "0% A, 100% B");
  expect(errors).toEqual([]);
});

test("Disco stays in the window where fullscreen is refused, and leaving fullscreen ends it", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () =>
      Promise.reject(new TypeError("Disallowed by permissions policy"));
  });
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto("/?probe");
  await openRack(page);
  await discoKey(page).focus();
  await page.keyboard.press("Enter");
  await expect(mainGlass(page)).toHaveAttribute("data-disco", "Shown");
  await expect
    .poll(async () => mainGlass(page).boundingBox())
    .toMatchObject({ x: 0, y: 0, width: 1024, height: 700 });
  // The Rack's key takes it back to the rack.
  await page.getByRole("button", { name: "Leave Disco" }).click();
  await expect(mainGlass(page)).toHaveAttribute("data-disco", "Off");
  await expect(discoKey(page)).toBeFocused();

  // Leaving fullscreen, as the browser's own Escape would, ends Disco too.
  await discoKey(page).click();
  await expect(mainGlass(page)).toHaveAttribute("data-disco", "Shown");
  await page.evaluate(() => document.dispatchEvent(new Event("fullscreenchange")));
  await expect(mainGlass(page)).toHaveAttribute("data-disco", "Off");
});

// A pixel near a screen's corner, as drawn: the glass's sheen is taken off first.
async function corner(page: Page, screen: string) {
  await page.addStyleTag({ content: "[data-bezel]::after { display: none !important }" });
  const image = PNG.sync.read(
    await page.locator(`canvas[aria-label="${screen} picture"]`).screenshot(),
  );
  // Inside the glass's own rounded corner, so only the picture is there.
  const i = (12 * image.width + 12) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
}

test("TV puts Main in a television's cabinet and tube, keeps it, and forced colours show it plain", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(steadyToneAndTap);
  await page.goto("/?probe");
  await openRack(page);
  const tv = page.locator('[data-rack-module="outputs"]').getByRole("slider", { name: "TV" });
  const mainBezel = page.locator('[data-bezel]:has([data-screen="Main"])');
  await expect(tv).toHaveAttribute("aria-valuetext", "Off");
  await expect(mainBezel).toHaveAttribute("data-bezel", "Glazed");
  expect((await rackStats(page)).tubes).toEqual([]);
  await expect.poll(() => corner(page, "Main")).not.toEqual([0, 0, 0]);

  await tv.focus();
  await page.keyboard.press("ArrowUp");
  await expect(tv).toHaveAttribute("aria-valuetext", "Main");
  await expect(mainBezel).toHaveAttribute("data-bezel", "Cathode");
  await expect(page.locator('[data-bezel]:has([data-screen="Monitor 1"])')).toHaveAttribute(
    "data-bezel",
    "Glazed",
  );
  expect((await rackStats(page)).tubes).toEqual(["Main"]);
  // The tube's corners fall off its glass.
  await expect.poll(() => corner(page, "Main")).toEqual([0, 0, 0]);

  // Kept between visits.
  await page.waitForTimeout(500);
  await page.reload();
  await openRack(page);
  await expect(tv).toHaveAttribute("aria-valuetext", "Main");
  await expect.poll(async () => (await rackStats(page)).tubes).toEqual(["Main"]);

  // Forced colours: the plain picture, whatever TV says, and back when they are not.
  await page.emulateMedia({ forcedColors: "active" });
  await expect.poll(async () => (await rackStats(page)).tubes).toEqual([]);
  await expect(tv).toHaveAttribute("aria-valuetext", "Main");
  await page.emulateMedia({ forcedColors: "none" });
  await expect.poll(async () => (await rackStats(page)).tubes).toEqual(["Main"]);

  // Monitors: both monitors, and Main plain again.
  await tv.focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await rackStats(page)).tubes).toEqual(["Monitor 1", "Monitor 2"]);
  await expect(mainBezel).toHaveAttribute("data-bezel", "Glazed");
  await expect.poll(() => corner(page, "Main")).not.toEqual([0, 0, 0]);
  expect(errors).toEqual([]);
});

for (const [width, height] of [
  [1920, 1080],
  [1440, 900],
  [1280, 720],
  [1100, 640],
] as const)
  test(`is one pane of glass at ${width} by ${height}: the rack, the screens and the lists, and no scroll`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await openRack(page);
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement!.scrollHeight))
      .toBe(height);
    const rack = await box("[data-rack]");
    const main = await box('[data-screen="Main"]');
    const monitor = await box('[data-screen="Monitor 2"]');
    const key = await box("[data-lists-key]");
    // The page's own message line is put away here: the rack's status line says it all,
    // and the view has the window to its foot.
    await expect(page.locator("main > footer")).toBeHidden();
    for (const part of [rack, main, monitor, key]) {
      expect(part.x).toBeGreaterThanOrEqual(0);
      expect(part.y).toBeGreaterThanOrEqual(0);
      expect(part.x + part.width).toBeLessThanOrEqual(width);
      expect(part.y + part.height).toBeLessThanOrEqual(height);
    }
    // The rack down the left, the screens beside it, the monitors under Main.
    expect(main.x).toBeGreaterThan(rack.x + rack.width);
    expect(monitor.y).toBeGreaterThan(main.y + main.height);
    // The rack takes most of the height, scaled to it.
    expect(rack.height).toBeGreaterThan(height * 0.75);
    // One case: the screens are in bays against the rack, each as tall as the rack's row
    // beside it, so the rails run on from the modules across the screens. Main takes most
    // of its bay's height.
    const rows = await page
      .locator("[data-rack-row]")
      .evaluateAll((all) =>
        all
          .map((row) => row.getBoundingClientRect())
          .map(({ x, y, right, bottom }) => ({ x, y, right, bottom })),
      );
    const bays = await page
      .locator("[data-bay]")
      .evaluateAll((all) =>
        all
          .map((bay) => bay.getBoundingClientRect())
          .map(({ x, y, right, bottom }) => ({ x, y, right, bottom })),
      );
    expect(bays).toHaveLength(2);
    bays.forEach((bay, i) => {
      expect(Math.abs(bay.x - rows[i]!.right)).toBeLessThan(1);
      expect(Math.abs(bay.y - rows[i]!.y)).toBeLessThan(1);
      expect(Math.abs(bay.bottom - rows[i]!.bottom)).toBeLessThan(1);
    });
    expect(main.y).toBeGreaterThan(bays[0]!.y);
    expect(main.y + main.height).toBeLessThan(bays[0]!.bottom);
    expect(main.height).toBeGreaterThan((bays[0]!.bottom - bays[0]!.y) * 0.6);
    // Main fills its bay from side to side, within the plate's margins, and the second
    // monitor reaches the bay's far side: no bare plate either side of the screens.
    expect(main.x - bays[0]!.x).toBeLessThan(48);
    expect(bays[0]!.right - (main.x + main.width)).toBeLessThan(48);
    expect(bays[1]!.right - (monitor.x + monitor.width)).toBeLessThan(48);
    expect(monitor.y).toBeGreaterThan(bays[1]!.y);
    expect(key.y + key.height).toBeLessThan(bays[1]!.bottom);
    // The lists are in a drawer, shut: out of the window and out of reach.
    const drawer = page.locator("[data-drawer]");
    await expect(drawer).toHaveJSProperty("inert", true);
    await expect(page.getByRole("button", { name: "Reset rack" })).toHaveCount(0);
    // Its key opens it at the window's right edge, with the focus in it; Escape shuts it,
    // with the focus back on its key, and the page never scrolls.
    await page.locator("[data-lists-key] button").focus();
    await page.keyboard.press("Enter");
    await expect(drawer).toHaveJSProperty("inert", false);
    await expect(page.getByRole("button", { name: "Reset rack" })).toHaveCount(1);
    await expect
      .poll(async () =>
        Math.round((await box("[data-drawer]")).x + (await box("[data-drawer]")).width),
      )
      .toBe(width);
    await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveJSProperty("inert", true);
    await expect(page.locator("[data-lists-key] button")).toBeFocused();
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBe(height);
    // A cable patched across the scaled rack lands on both its sockets.
    await page.getByRole("button", { name: "Beat out" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Mix fade in" }).focus();
    await page.keyboard.press("Enter");
    const cable = page.locator('[data-cable="beat-out>mix-fade-in"]');
    await expect(cable).toHaveCount(1);
    const from = await box('[data-port="beat-out"]');
    const to = await box('[data-port="mix-fade-in"]');
    await expect
      .poll(async () => {
        const drawn = await box('[data-cable="beat-out>mix-fade-in"]');
        // The drawing reaches past each end by the cable's half-width and its plug's rim.
        return [
          Math.abs(drawn.x - (to.x + to.width / 2)) < 14,
          Math.abs(drawn.x + drawn.width - (from.x + from.width / 2)) < 14,
          Math.abs(drawn.y - (to.y + to.height / 2)) < 14,
        ];
      })
      .toEqual([true, true, true]);
    expect(errors).toEqual([]);
  });

for (const width of [1000, 600])
  test(`below a desktop's size, at ${width} wide, the Rack view scrolls, its screens' bays over its rack`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await openRack(page);
    const rack = (await page.locator("[data-rack]").boundingBox())!;
    const main = (await page.locator('[data-screen="Main"]').boundingBox())!;
    expect(rack.y).toBeGreaterThan(main.y + main.height);
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBeGreaterThan(800);
    // Whatever the status line says, the bays hold their screens and the lists' key, and
    // the page is no wider than the window.
    await page.locator('[data-port="milk-b-out"]').focus();
    await page.keyboard.press("Enter");
    const bay = (await page.locator("[data-bay]").last().boundingBox())!;
    for (const part of ['[data-screen="Monitor 2"]', "[data-lists-key]"]) {
      const box = (await page.locator(part).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(bay.x + bay.width);
    }
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBe(width);
  });

test("says why nothing is heard when Play is pressed with no track, in the Player and the Rack", async ({
  page,
}) => {
  await page.goto("/");
  await expect(said(page)).toHaveText("Ready");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(said(page)).toHaveText("No track loaded · Load an MP3 to hear it, or press Demo");
  await openRack(page);
  await page
    .locator('[data-rack-module="track"]')
    .getByRole("button", { name: "Resume", exact: true })
    .click();
  await expect(rackSaid(page)).toHaveText(
    "No track to play: load an MP3 with the Track module's Load track, or drop one on it.",
  );
});

test("says the browser is holding the sound back when it never lets the audio start", async ({
  page,
}) => {
  // As a browser that blocks the sound does: the resume never settles.
  await page.addInitScript(() => {
    AudioContext.prototype.resume = () => new Promise<void>(() => undefined);
  });
  await page.goto("/");
  await expect(said(page)).toHaveText("Ready");
  await page.getByLabel("MP3 audio").setInputFiles(tone);
  await expect(said(page)).toHaveText("left-tone.mp3 ready · Press Play");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(said(page)).toHaveText(
    /^Playback failed · the browser is holding the sound back \(audio \w+\); check it may play sound here$/,
  );
});
