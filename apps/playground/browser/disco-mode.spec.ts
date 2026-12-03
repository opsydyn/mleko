import { expect, test } from "@playwright/test";

test("Disco controls the existing live mix and returns it to the desk", async ({ page }) => {
  const source = new URL("../../../verification/audio-sync/physical/pulses.mp3", import.meta.url)
    .pathname;
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  for (const side of ["A", "B"]) {
    await page.getByLabel("Load track for deck " + side).setInputFiles(source);
    await page.getByRole("button", { name: "Play deck " + side, exact: true }).click();
  }
  const canvas = page.locator("#dj-program-slot canvas");
  const original = await canvas.elementHandle();
  const enter = page.getByRole("button", { name: "Disco mode", exact: true });
  await expect(enter).toBeVisible();
  await enter.click();
  const dock = page.getByRole("region", { name: "Disco controls" });
  await expect(dock).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains("dj-program")))
    .toBe(true);
  const hide = page.getByRole("button", { name: "Hide controls" });
  await expect(hide).toBeFocused();
  const cross = dock.getByRole("slider");
  await cross.press("End");
  await expect(cross).toHaveAttribute("aria-valuenow", "1");
  await dock.getByRole("button", { name: "Pause deck B" }).click();
  await expect(dock.getByRole("button", { name: "Play deck B" })).toBeVisible();
  await page.keyboard.press("h");
  const show = page.getByRole("button", { name: "Show controls" });
  await expect(show).toBeFocused();
  await expect(dock).toBeHidden();
  await expect(page.getByRole("button", { name: "DJ desk", exact: true })).toBeHidden();
  await show.click();
  await expect(dock.getByRole("button", { name: "Pause deck A" })).toBeVisible();
  await page.getByRole("button", { name: "DJ desk", exact: true }).click();
  await expect(enter).toBeFocused();
  await expect(page.getByRole("slider", { name: "Crossfader", exact: true })).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await expect(page.getByRole("button", { name: "Play deck B", exact: true })).toBeVisible();
  expect(await canvas.evaluate((current, prior) => current === prior, original)).toBe(true);
  await enter.click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await expect(enter).toBeFocused();
});

test("Disco fills a narrow viewport when native fullscreen is denied", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    HTMLElement.prototype.requestFullscreen = async () => {
      throw new TypeError("Fullscreen unavailable");
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const enter = page.getByRole("button", { name: "Disco mode", exact: true });
  await enter.click();
  await expect(page.getByRole("button", { name: "Hide controls" })).toBeFocused();
  expect(await page.locator("#dj-program-slot canvas").boundingBox()).toEqual({
    x: 0,
    y: 0,
    width: 390,
    height: 844,
  });
  await page.keyboard.press("h");
  await expect(page.getByRole("button", { name: "Show controls" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(enter).toBeFocused();
});
