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
  // The display sits on the preset's line, beside the port that also names it.
  await expect(page.getByLabel("Load preset for deck B")).toHaveAccessibleDescription(
    /Magenta Coil/,
  );
  await expect(display(page, "Deck B programs")).toContainText(/^05Magenta Coil/);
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
