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
  // The lamp is the running demo's, which may put it out or light it between one look and
  // the next. So it is read lit, switched off, held half way down and read dark in one
  // visit to the page, which the demo cannot come between, and put back as it was found.
  const read = await lamp.evaluate((element) => {
    const colour = () => getComputedStyle(element).backgroundColor;
    const times = () => getComputedStyle(element).transitionDuration;
    const settle = () => {
      for (const fade of element.getAnimations()) fade.finish();
    };
    const wasLit = element.hasAttribute("data-lit");
    element.setAttribute("data-lit", "");
    const lit = { times: times(), colour: (settle(), colour()) };
    element.removeAttribute("data-lit");
    element.style.setProperty("--lamp-level", "0");
    const fades = element.getAnimations();
    for (const fade of fades) {
      fade.pause();
      fade.currentTime = 90;
    }
    const mid = { fading: fades.length, colour: colour(), times: times() };
    const dark = (settle(), colour());
    element.style.removeProperty("--lamp-level");
    element.toggleAttribute("data-lit", wasLit);
    return { lit, mid, dark };
  });
  const longest = (times: string) => Math.max(...times.split(", ").map(parseFloat));
  // Lit, the time it would take to light: under a twentieth of a second.
  expect(longest(read.lit.times)).toBeLessThan(0.05);
  // Switched off, it fades over a fifth of a second, and half way down is between the two.
  expect(read.mid.fading).toBeGreaterThan(0);
  expect(longest(read.mid.times)).toBeCloseTo(0.18, 2);
  const [lit, between, dark] = [
    await green(page, read.lit.colour),
    await green(page, read.mid.colour),
    await green(page, read.dark),
  ];
  expect(dark).toBeLessThan(lit);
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
