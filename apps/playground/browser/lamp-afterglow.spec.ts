import { expect, test, type Page } from "@playwright/test";

// A lamp is not lit or dark in an instant: it comes up quickly and goes out more slowly,
// so one flashed on a beat is seen as a pulse. Only a browser can say that the colour is
// part way between lit and dark a moment after the lamp is switched off.
const startDemo = async (page: Page) => {
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
  return page.locator('.dj-summary[data-side="A"] .dj-state [data-lamp="Round"]');
};
// How green a colour is, from 0 to 1. A colour part way through a fade is given in the
// space it is mixed in, so it is painted and read back.
const green = (page: Page, colour: string) =>
  page.evaluate((paint) => {
    const context = new OffscreenCanvas(1, 1).getContext("2d")!;
    context.fillStyle = paint;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[1]! / 255;
  }, colour);

test("a deck's state lamp fades out over a fifth of a second, and comes up faster", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const lamp = await startDemo(page);
  await expect(lamp).toHaveAttribute("data-lit", "");
  const times = (await lamp.evaluate((element) => getComputedStyle(element).transitionDuration))
    .split(", ")
    .map(parseFloat);
  // Lit, the time it would take to light: under a twentieth of a second.
  expect(Math.max(...times)).toBeLessThan(0.05);
  const lit = await green(
    page,
    await lamp.evaluate((element) => getComputedStyle(element).backgroundColor),
  );

  // Switched off, it is held half way down, and read there.
  const mid = await lamp.evaluate((element) => {
    element.removeAttribute("data-lit");
    element.style.setProperty("--lamp-level", "0");
    const fades = element.getAnimations();
    for (const fade of fades) {
      fade.pause();
      fade.currentTime = 90;
    }
    return {
      fading: fades.length,
      colour: getComputedStyle(element).backgroundColor,
      times: getComputedStyle(element).transitionDuration,
    };
  });
  expect(mid.fading).toBeGreaterThan(0);
  expect(Math.max(...mid.times.split(", ").map(parseFloat))).toBeCloseTo(0.18, 2);
  const dark = await green(
    page,
    await lamp.evaluate((element) => {
      for (const fade of element.getAnimations()) fade.finish();
      return getComputedStyle(element).backgroundColor;
    }),
  );
  expect(dark).toBeLessThan(lit);
  const between = await green(page, mid.colour);
  expect(between).toBeGreaterThan(dark + 0.05);
  expect(between).toBeLessThan(lit - 0.05);
});

test("with motion reduced a lamp changes at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const lamp = await startDemo(page);
  await expect(lamp).toHaveAttribute("data-lit", "");
  const still = await lamp.evaluate((element) => {
    element.removeAttribute("data-lit");
    element.style.setProperty("--lamp-level", "0");
    return {
      fading: element.getAnimations().length,
      times: getComputedStyle(element).transitionDuration,
    };
  });
  expect(still).toEqual({ fading: 0, times: "0s" });
});
