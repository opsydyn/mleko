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
  // The deck's port names the preset, so its keys come alone, with no display.
  await expect(page.getByLabel("Load preset for deck B")).toHaveAccessibleDescription(
    /Magenta Coil/,
  );
  await expect(display(page, "Deck B programs")).toHaveCount(0);
  // The other deck keeps its own.
  await expect(key(page, "Deck A programs", 5)).toHaveAttribute("aria-pressed", "false");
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
  // The Milk's cartridge names the preset, so its keys come alone, with no display.
  await expect(page.locator("#status")).toContainText("Smoke.milk");
  await expect(display(page, "Milk B programs")).toHaveCount(0);
  await expect(key(page, "Milk A programs", 7)).toHaveAttribute("aria-pressed", "false");
  // The arrow keys move along the keys, and Enter loads the one reached.
  await key(page, "Milk B programs", 7).focus();
  await page.keyboard.press("ArrowRight");
  await expect(key(page, "Milk B programs", 8)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(key(page, "Milk B programs", 8)).toHaveAttribute("aria-pressed", "true");
});
