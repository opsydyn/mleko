import { test, expect, type Page } from "@playwright/test";

// Ten presets to hand in every mode, on a synth's program keys: a key loads its program as
// a chosen preset is loaded, its lamp lights, and the display names it. A preset of the
// user's own is named there too, with no key lit.

const memory = (page: Page, label: string) => page.getByRole("group", { name: label, exact: true });
const key = (page: Page, label: string, index: number) =>
  memory(page, label).getByRole("button", { name: new RegExp(`^Program ${index}, `) });
const display = (page: Page, label: string) =>
  memory(page, label).locator("[data-program-display]");

const mine = {
  name: "mine.milk",
  mimeType: "text/plain",
  buffer: Buffer.from("[preset00]\nfDecay=0.98\nzoom=1.01\n"),
};

test("the Player's program keys load a preset, and its own preset is named with none lit", async ({
  page,
}) => {
  await page.goto("/");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await expect(memory(page, "Programs").getByRole("button")).toHaveCount(10);
  await key(page, "Programs", 3).click();
  await expect(status).toContainText(/Loaded .+\.milk/);
  await expect(key(page, "Programs", 3)).toHaveAttribute("aria-pressed", "true");
  await expect(display(page, "Programs")).toContainText(/^03/);
  await page.getByLabel("MilkDrop preset").setInputFiles(mine);
  await expect(status).toContainText("mine.milk");
  await expect(display(page, "Programs")).toHaveText("--mine");
  await expect(memory(page, "Programs").locator("button[aria-pressed=true]")).toHaveCount(0);
});

test("each DJ deck has its own program keys", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await key(page, "Deck B programs", 5).click();
  await expect(key(page, "Deck B programs", 5)).toHaveAttribute("aria-pressed", "true");
  // A deck's keys stand alone: the preset's port names what is loaded.
  await expect(page.getByLabel("Load preset for deck B")).toHaveAccessibleDescription(
    /Magenta Coil/,
  );
  await expect(display(page, "Deck B programs")).toHaveCount(0);
  // The other deck keeps its own.
  await expect(key(page, "Deck A programs", 5)).toHaveAttribute("aria-pressed", "false");
});

// A square desk's deck cards are narrow: beside the port, ten keys squeezed it to nothing.
// Upright, the cards have the height for the keys on a line of their own; on its side they
// have not, and the port and the keys share the line.
for (const [width, height, keysUnder] of [
  [820, 1180, true],
  [1024, 768, false],
] as const)
  test(`a square DJ desk ${width} wide keeps the preset's port beside its program keys`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.getByRole("button", { name: "DJ", exact: true }).click();
    await expect(page.locator(".dj-desk")).toHaveAttribute("data-layout", "Square");
    for (const side of ["A", "B"]) {
      const card = page.locator(`.dj-summary[data-side="${side}"]`);
      const line = (await card.locator(".dj-preset").boundingBox())!;
      const port = (await card.locator(".dj-cart").boundingBox())!;
      const keys = (await card.locator(".dj-programs").boundingBox())!;
      expect(port.width).toBeGreaterThan(90);
      expect(keys.y >= port.y + port.height).toBe(keysUnder);
      // Neither runs out of the line.
      expect(keys.x + keys.width).toBeLessThanOrEqual(line.x + line.width + 1);
    }
    await key(page, "Deck A programs", 3).click();
    await expect(key(page, "Deck A programs", 3)).toHaveAttribute("aria-pressed", "true");
  });

// Ten keys in one row across a deck's card were 10 to 14px across on most screens. They
// stand in two rows of five wherever the desk has the height: beside the wide desk's
// readings, under the low desk's waveform, and under the port on an upright desk in a
// space taller than it was drawn for. A second row there is taken from the picture, so a
// desk drawn to the full height of its space keeps the ten in one.
const deckKeys = async (page: Page, width: number, height: number, layout: string) => {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(page.locator(".dj-desk")).toHaveAttribute("data-layout", layout);
  // The desk is drawn once it has measured its space and set its unit.
  await expect
    .poll(() =>
      page
        .locator(".dj-programs button")
        .first()
        .evaluate((element) => element.getBoundingClientRect().width),
    )
    .toBeGreaterThan(0);
};
const boxes = (page: Page, side: string) =>
  page.locator(`.dj-summary[data-side="${side}"]`).evaluate((card) => {
    const box = (element: Element) => {
      const { left, top, right, bottom, width } = element.getBoundingClientRect();
      return { left, top, right, bottom, width };
    };
    const one = (selector: string) => box(card.querySelector(selector)!);
    return {
      card: box(card),
      keys: [...card.querySelectorAll(".dj-programs button")].map(box),
      rest: [
        one(".dj-track"),
        one(".dj-wave"),
        one(".dj-cart"),
        one('[aria-label$="tempo readings"]'),
      ],
    };
  });

for (const [width, height, layout, least] of [
  [1440, 900, "Wide", 22],
  [1280, 720, "Wide", 18],
  [820, 1180, "Square", 24],
  [390, 844, "Tall", 18],
  [960, 640, "Low", 14],
  [844, 390, "Low", 13],
] as const)
  test(`a ${layout} DJ desk ${width} wide stands its program keys in two rows, each ${least}px across or more`, async ({
    page,
  }) => {
    await deckKeys(page, width, height, layout);
    for (const side of ["A", "B"]) {
      const programs = page.locator(`.dj-summary[data-side="${side}"] .dj-programs`);
      await expect(programs).toHaveAttribute("data-rows", "2");
      const { card, keys, rest } = await boxes(page, side);
      expect(keys).toHaveLength(10);
      // Five to a row, the second under the first.
      for (const [index, key] of keys.entries()) {
        expect(key.width).toBeGreaterThanOrEqual(least);
        expect(Math.abs(key.top - keys[index < 5 ? 0 : 5]!.top)).toBeLessThan(0.5);
        expect(Math.abs(key.left - keys[index % 5]!.left)).toBeLessThan(0.5);
        // On its card, and clear of everything else there.
        expect(key.left).toBeGreaterThanOrEqual(card.left);
        expect(key.right).toBeLessThanOrEqual(card.right);
        expect(key.bottom).toBeLessThanOrEqual(card.bottom);
        for (const other of rest)
          expect(
            key.right <= other.left ||
              key.left >= other.right ||
              key.bottom <= other.top ||
              key.top >= other.bottom,
          ).toBe(true);
      }
      expect(keys[5]!.top).toBeGreaterThanOrEqual(keys[0]!.bottom);
      // No two share a press.
      expect(keys[1]!.left).toBeGreaterThanOrEqual(keys[0]!.right);
    }
    await key(page, "Deck A programs", 7).click();
    await expect(key(page, "Deck A programs", 7)).toHaveAttribute("aria-pressed", "true");
    // The arrow keys move over the keys as they stand: down and up between the rows,
    // staying where there is no row to go to, and left and right along them.
    await page.keyboard.press("ArrowUp");
    await expect(key(page, "Deck A programs", 2)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(key(page, "Deck A programs", 2)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(key(page, "Deck A programs", 3)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(key(page, "Deck A programs", 8)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(key(page, "Deck A programs", 8)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(key(page, "Deck A programs", 8)).toHaveAttribute("aria-pressed", "true");
  });

for (const [width, height, layout] of [
  [1024, 768, "Square"],
  [390, 664, "Tall"],
] as const)
  test(`a ${layout} DJ desk drawn to the full height of a space ${width} wide keeps its program keys in one row`, async ({
    page,
  }) => {
    await deckKeys(page, width, height, layout);
    const programs = page.locator('.dj-summary[data-side="A"] .dj-programs');
    await expect(programs).toHaveAttribute("data-rows", "1");
    const { card, keys } = await boxes(page, "A");
    expect(keys).toHaveLength(10);
    for (const key of keys) {
      expect(Math.abs(key.top - keys[0]!.top)).toBeLessThan(0.5);
      expect(key.width).toBeGreaterThanOrEqual(12);
      expect(key.right).toBeLessThanOrEqual(card.right);
    }
    // In one row, down and up move along it.
    await key(page, "Deck A programs", 4).focus();
    await page.keyboard.press("ArrowDown");
    await expect(key(page, "Deck A programs", 5)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(key(page, "Deck A programs", 4)).toBeFocused();
  });

test("each Milk in the Rack has its own program keys, and Tab enters them once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const status = page.locator("#status");
  await expect(status).toHaveText("Ready");
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  await expect(status).toContainText("Rack ready");
  await key(page, "Milk B programs", 7).click();
  await expect(key(page, "Milk B programs", 7)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#status")).toContainText("Smoke.milk");
  await expect(display(page, "Milk B programs")).toContainText(/^07Smoke/);
  await expect(key(page, "Milk A programs", 7)).toHaveAttribute("aria-pressed", "false");
  // The arrow keys move along the keys, and Enter loads the one reached.
  await key(page, "Milk B programs", 7).focus();
  await page.keyboard.press("ArrowRight");
  await expect(key(page, "Milk B programs", 8)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(key(page, "Milk B programs", 8)).toHaveAttribute("aria-pressed", "true");
});
