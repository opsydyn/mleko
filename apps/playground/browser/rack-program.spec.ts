import { expect, test, type Locator, type Page } from "@playwright/test";
import { PNG } from "pngjs";

// The Rack program on its test scene: three Milks on one device, a Mix and three screens.

type Milk = "A" | "B" | "C";
interface Cable {
  readonly from: string;
  readonly to: string;
}
declare global {
  interface Window {
    readonly widmoRack: {
      patch(cables: ReadonlyArray<Cable>): void;
      mix(value: number): void;
      blend(mode: "Fade" | "Add" | "Screen" | "Multiply" | "Difference"): void;
      tube(screen: "Main" | "Monitor 1" | "Monitor 2", on: boolean): void;
      depth(value: number): void;
      beat(rate: "Beat" | "2 beats" | "Bar" | "2 bars", shape: "Swing" | "Pulse" | "Ramp"): void;
      beats(source: {
        spans: ReadonlyArray<{ from: number; bpm: number; beat: number }>;
        count: number;
        downbeat: number | null;
      }): void;
      hear(seconds: number, running?: boolean): void;
      level(value: number): void;
      load(milk: Milk, text: string): Promise<boolean>;
      stats(): {
        frames: number;
        awake: ReadonlyArray<Milk>;
        steps: Record<Milk, number>;
        fading: boolean;
        fade: { source: "Nothing" | "Beat" | "Track"; signal: number; amount: number };
      };
    };
  }
}

const colourPreset = (red: number, green: number, blue: number) =>
  [
    "MILKDROP_PRESET_VERSION=201",
    "PSVERSION_COMP=2",
    "[preset00]",
    "fWaveAlpha=0",
    `comp_1=\`shader_body { ret=float3(${red},${green},${blue}); }`,
  ].join("\n");

async function centre(canvas: Locator) {
  const image = PNG.sync.read(await canvas.screenshot());
  const i = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
}
const screen = (page: Page, name: string) => page.locator(`canvas[aria-label="${name}"]`);
const red = [255, 0, 0],
  green = [0, 255, 0],
  blue = [0, 0, 255];

// Milk A red, B blue and C green, each dissolved in.
async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?scene=rack");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.evaluate(
    ([a, b, c]) =>
      Promise.all([
        window.widmoRack.load("A", a!),
        window.widmoRack.load("B", b!),
        window.widmoRack.load("C", c!),
      ]),
    [colourPreset(1, 0, 0), colourPreset(0, 0, 1), colourPreset(0, 1, 0)],
  );
  await expect.poll(() => centre(screen(page, "Monitor 2"))).toEqual(green);
  return errors;
}
const stats = (page: Page) => page.evaluate(() => window.widmoRack.stats());
const patch = (page: Page, cables: ReadonlyArray<Cable>) =>
  page.evaluate((it) => window.widmoRack.patch(it), cables);

test("with no cables, Main shows the Mix of A and B and the monitors show A and C", async ({
  page,
}) => {
  const errors = await open(page);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  await expect.poll(() => centre(screen(page, "Monitor 1"))).toEqual(red);
  await page.evaluate(() => window.widmoRack.mix(1));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(blue);
  await page.evaluate(() => window.widmoRack.mix(0.5));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual([188, 0, 188]);
  expect((await stats(page)).awake).toEqual(["A", "B", "C"]);
  expect(errors).toEqual([]);
});

test("Main dissolves to a new source; the monitors cut", async ({ page }) => {
  const errors = await open(page);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  await patch(page, [{ from: "milk-c-out", to: "main-in" }]);
  // Partway, Main shows some of each.
  await expect
    .poll(
      async () => {
        const [r, g, b] = await centre(screen(page, "Main"));
        return r! > 30 && g! > 30 && b === 0;
      },
      { intervals: [10] },
    )
    .toBe(true);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(green);
  await expect.poll(async () => (await stats(page)).fading).toBe(false);
  // A monitor's change starts no dissolve.
  await patch(page, [
    { from: "milk-c-out", to: "main-in" },
    { from: "milk-c-out", to: "monitor-1-in" },
  ]);
  expect((await stats(page)).fading).toBe(false);
  await expect.poll(() => centre(screen(page, "Monitor 1"))).toEqual(green);
  expect(errors).toEqual([]);
});

test("under reduced motion, Main cuts too", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = await open(page);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  await patch(page, [{ from: "milk-c-out", to: "main-in" }]);
  expect((await stats(page)).fading).toBe(false);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(green);
  expect(errors).toEqual([]);
});

test("a Milk no screen reaches is not stepped, and wakes when one does", async ({ page }) => {
  const errors = await open(page);
  // C on Main leaves nothing showing B.
  await patch(page, [{ from: "milk-c-out", to: "main-in" }]);
  expect((await stats(page)).awake).toEqual(["A", "C"]);
  const asleep = (await stats(page)).steps;
  await expect.poll(async () => (await stats(page)).steps.C).toBeGreaterThan(asleep.C + 10);
  expect((await stats(page)).steps.B).toBe(asleep.B);
  // B on Monitor 2 wakes it.
  await patch(page, [
    { from: "milk-c-out", to: "main-in" },
    { from: "milk-b-out", to: "monitor-2-in" },
  ]);
  await expect.poll(async () => (await stats(page)).steps.B).toBeGreaterThan(asleep.B + 10);
  await expect.poll(() => centre(screen(page, "Monitor 2"))).toEqual(blue);
  expect(errors).toEqual([]);
});

test("a preset that fails leaves its Milk's picture running", async ({ page }) => {
  const errors = await open(page);
  const failed = await page.evaluate(() =>
    window.widmoRack
      .load("C", "PSVERSION_COMP=2\n[preset00]\ncomp_1=`shader_body { ret=missing_function(uv); }")
      .then(
        () => "",
        (error: { message: string }) => error.message,
      ),
  );
  expect(failed).toMatch(/missing_function|unsupported/i);
  await expect.poll(() => centre(screen(page, "Monitor 2"))).toEqual(green);
  expect(errors).toEqual([]);
});

// The compositor's own transfer: stored values are sRGB-encoded, blended in linear light.
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encoded = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const blendsOnCpu = {
  Fade: (_a: number, b: number) => b,
  Add: (a: number, b: number) => Math.min(a + b, 1),
  Screen: (a: number, b: number) => 1 - (1 - a) * (1 - b),
  Multiply: (a: number, b: number) => a * b,
  Difference: (a: number, b: number) => Math.abs(a - b),
} as const;

test("lays B onto A in each blend mode, as the same sum on the CPU does", async ({ page }) => {
  const errors = await open(page);
  // Two mid colours, so no blend is trivially black or white.
  await page.evaluate(
    ([a, b]) => Promise.all([window.widmoRack.load("A", a!), window.widmoRack.load("B", b!)]),
    [colourPreset(0.6, 0.3, 0.1), colourPreset(0.2, 0.5, 0.8)],
  );
  await page.evaluate(() => window.widmoRack.mix(0));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual([153, 77, 26]);
  await page.evaluate(() => window.widmoRack.mix(1));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual([51, 128, 204]);
  // What each picture holds, as stored: the reference starts from the same bytes.
  const a = [153, 77, 26].map((c) => linear(c / 255));
  const b = [51, 128, 204].map((c) => linear(c / 255));
  for (const [mode, blended] of Object.entries(blendsOnCpu))
    for (const amount of [0.5, 1]) {
      await page.evaluate(
        ([m, t]) => {
          window.widmoRack.blend(m as "Fade");
          window.widmoRack.mix(t as number);
        },
        [mode, amount] as const,
      );
      const expected = a.map((ac, i) => {
        const shown = ac + (blended(ac, b[i]!) - ac) * amount;
        return Math.round(encoded(shown) * 255);
      });
      await expect
        .poll(
          async () => {
            const got = await centre(screen(page, "Main"));
            return got.every((c, i) => Math.abs(c - expected[i]!) <= 2) ? expected : got;
          },
          { message: `${mode} at ${amount}` },
        )
        .toEqual(expected);
    }
  // The monitors show one Milk each, whatever the Mix's blend.
  expect(await centre(screen(page, "Monitor 1"))).toEqual([153, 77, 26]);
  expect(errors).toEqual([]);
});

// Two beats a second, one on the hour: a beat at 0, 0.5, 1 … seconds of the track.
const twoBeats = { spans: [{ from: 0, bpm: 120, beat: 0 }], count: 1, downbeat: null };
const fadeIn = { from: "beat-out", to: "mix-fade-in" };
const purple = [188, 0, 188];

test("the Beat into the Mix's fade swings Main between A and B on the beat", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate((source) => {
    window.widmoRack.mix(0.5);
    window.widmoRack.beats(source);
    window.widmoRack.beat("Beat", "Pulse");
  }, twoBeats);
  await patch(page, [fadeIn]);
  // On the beat, Pulse is up: the fader's centre plus half of it, all B.
  await page.evaluate(() => window.widmoRack.hear(10));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(blue);
  // In the second half of the beat it is down: all A.
  await page.evaluate(() => window.widmoRack.hear(10.3));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  // Swing a quarter of the way through a beat is at its middle: the fader alone.
  await page.evaluate(() => {
    window.widmoRack.beat("Beat", "Swing");
    window.widmoRack.hear(10.125);
  });
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(purple);
  // Half the depth moves the fade half as far: from the centre to three quarters.
  await page.evaluate(() => {
    window.widmoRack.beat("Beat", "Pulse");
    window.widmoRack.depth(0.5);
    window.widmoRack.hear(10);
  });
  await expect
    .poll(async () => (await stats(page)).fade)
    .toEqual({
      source: "Beat",
      signal: 1,
      amount: 0.75,
    });
  // Running, it swings both ways within a second, as the beat goes by.
  await page.evaluate(() => {
    window.widmoRack.depth(1);
    window.widmoRack.hear(20, true);
  });
  const seen = new Set<number>();
  await expect
    .poll(async () => {
      seen.add((await stats(page)).fade.amount);
      return seen.has(0) && seen.has(1);
    })
    .toBe(true);
  // Monitors show their Milks, whatever the fade.
  expect(await centre(screen(page, "Monitor 1"))).toEqual(red);
  expect(errors).toEqual([]);
});

test("with no cable in the fade, the fader alone decides Main, whatever the beat", async ({
  page,
}) => {
  const errors = await open(page);
  await page.evaluate((source) => {
    window.widmoRack.beats(source);
    window.widmoRack.beat("Beat", "Pulse");
    window.widmoRack.mix(0);
    window.widmoRack.hear(10);
  }, twoBeats);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  expect((await stats(page)).fade).toEqual({ source: "Nothing", signal: 0, amount: 0 });
  // Taken out again, the fade goes back to the fader.
  await patch(page, [fadeIn]);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(purple);
  await patch(page, []);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  expect(errors).toEqual([]);
});

test("a beat-less track leaves the fade at the fader", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    window.widmoRack.beats({ spans: [], count: 1, downbeat: null });
    window.widmoRack.beat("Beat", "Pulse");
    window.widmoRack.mix(0.5);
    window.widmoRack.hear(10);
  });
  await patch(page, [fadeIn]);
  await expect
    .poll(async () => (await stats(page)).fade)
    .toEqual({
      source: "Beat",
      signal: 0,
      amount: 0.5,
    });
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(purple);
  expect(errors).toEqual([]);
});

test("under reduced motion the Beat only swings, so Main never cuts on the beat", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = await open(page);
  await page.evaluate((source) => {
    window.widmoRack.mix(0.5);
    window.widmoRack.beats(source);
    window.widmoRack.beat("Beat", "Pulse");
    // A quarter into the beat: Pulse would be all B; a Swing is at the fader.
    window.widmoRack.hear(10.125);
  }, twoBeats);
  await patch(page, [fadeIn]);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(purple);
  expect(errors).toEqual([]);
});

test("the Track's audio into the fade brings B in as the track gets louder", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    window.widmoRack.mix(0.5);
    window.widmoRack.level(1);
  });
  await patch(page, [{ from: "track-out", to: "mix-fade-in" }]);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(blue);
  expect((await stats(page)).fade.source).toBe("Track");
  // Silent, the level sinks as the meter's does, and A comes back.
  await page.evaluate(() => window.widmoRack.level(0));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  expect(errors).toEqual([]);
});

// A column of pixels down the middle of a screen, as brightness, and a corner pixel.
async function tubeLook(canvas: Locator) {
  const image = PNG.sync.read(await canvas.screenshot());
  const at = (x: number, y: number) => {
    const i = (y * image.width + x) * 4;
    return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!] as const;
  };
  const middle = Math.floor(image.width / 2);
  const rows = Array.from({ length: 12 }, (_, k) => {
    const [r, g, b] = at(middle, Math.floor(image.height / 2) + k);
    return r + g + b;
  });
  return {
    corner: at(1, 1),
    centre: at(middle, Math.floor(image.height / 2)),
    top: at(middle, Math.floor(image.height * 0.15)),
    lines: Math.max(...rows) / Math.max(1, Math.min(...rows)),
    bytes: image.data,
  };
}

test("a screen switched to a television bends, lines and masks its picture, and only it", async ({
  page,
}) => {
  const errors = await open(page);
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  await page.evaluate(() => window.widmoRack.tube("Main", true));
  // Warming up, the picture opens from a line across the middle: the top is still dark.
  const warming = await tubeLook(screen(page, "Main"));
  expect(warming.top).toEqual([0, 0, 0]);
  await page.waitForTimeout(1200);
  const warm = await tubeLook(screen(page, "Main"));
  // The corners fall off the tube; the lines are well apart in brightness; red stays red.
  expect(warm.corner).toEqual([0, 0, 0]);
  expect(warm.lines).toBeGreaterThan(1.3);
  expect(warm.centre[0]).toBeGreaterThan(120);
  expect(warm.centre[0]).toBeGreaterThan(warm.centre[1] + 60);
  expect(warm.top[0]).toBeGreaterThan(60);
  // The monitors are as they were.
  await expect.poll(() => centre(screen(page, "Monitor 1"))).toEqual(red);
  expect((await tubeLook(screen(page, "Monitor 1"))).lines).toBe(1);
  // Switched off, Main is plain again.
  await page.evaluate(() => window.widmoRack.tube("Main", false));
  await expect.poll(() => centre(screen(page, "Main"))).toEqual(red);
  expect((await tubeLook(screen(page, "Main"))).corner).toEqual(red);
  expect(errors).toEqual([]);
});

test("under reduced motion a television comes on at once and holds still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = await open(page);
  await page.evaluate(() => window.widmoRack.tube("Monitor 2", true));
  await expect
    .poll(async () => (await tubeLook(screen(page, "Monitor 2"))).corner)
    .toEqual([0, 0, 0]);
  const first = await tubeLook(screen(page, "Monitor 2"));
  // No warm-up: the top of the picture is lit from the first frame.
  expect(first.top[1]).toBeGreaterThan(60);
  await page.waitForTimeout(500);
  const later = await tubeLook(screen(page, "Monitor 2"));
  expect(Buffer.compare(Buffer.from(first.bytes), Buffer.from(later.bytes))).toBe(0);
  expect(errors).toEqual([]);
});
