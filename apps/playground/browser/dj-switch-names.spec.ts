import { test, expect } from "@playwright/test";

// The names printed beside the filter switch were 9px on every desk, while the desk's
// other legends are printed at its scale: on a large desk they were the smallest
// lettering on the mixer, and on a phone on its side, where the desk is a scale model of
// itself, the heaviest. They are a small legend, nine of the desk's units to a full
// legend's ten, and like any legend never under the desk's floor.
for (const [width, height, layout, floor] of [
  [1920, 1080, "Wide", 9],
  [1440, 900, "Wide", 9],
  [390, 844, "Tall", 9],
  [960, 640, "Low", 7],
  [844, 390, "Low", 7],
] as const)
  test(`a ${layout} DJ desk ${width} wide prints its filter switch's names at its legends' scale`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.getByRole("button", { name: "DJ", exact: true }).click();
    await expect(page.locator(".dj-desk")).toHaveAttribute("data-layout", layout);
    const names = page.locator('.dj-colour [aria-hidden="true"] span');
    await expect(names).toHaveText(["Filter", "Echo", "Gate"]);
    // The desk is drawn once it has measured its space and set its unit.
    await expect
      .poll(() =>
        page
          .locator(".dj-desk")
          .evaluate((desk) => getComputedStyle(desk).getPropertyValue("--u").trim()),
      )
      .toMatch(/px$/);
    const sizes = await page.locator(".dj-console").evaluate((console_) => {
      const size = (text: string) =>
        parseFloat(
          getComputedStyle(
            [...console_.querySelectorAll("*")].find(
              (element) => element.children.length === 0 && element.textContent === text,
            )!,
          ).fontSize,
        );
      return { master: size("Master"), names: ["Filter", "Echo", "Gate"].map(size) };
    });
    expect(sizes.master).toBeGreaterThanOrEqual(floor);
    for (const name of sizes.names)
      expect(name).toBeCloseTo(Math.max(floor, 0.9 * sizes.master), 1);
    // Each name is still on the mixer's card, clear of the knobs either side of it.
    const { card, printed, knobs } = await page.locator(".dj-colour").evaluate((colour) => {
      const box = (element: Element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { left, top, right, bottom };
      };
      const host = colour.closest(".dj-card")!;
      return {
        card: box(host),
        printed: [...colour.querySelectorAll('[aria-hidden="true"] span')].map(box),
        knobs: [...host.querySelectorAll('[role="slider"]')]
          .filter((knob) => !colour.contains(knob))
          .map(box),
      };
    });
    for (const name of printed) {
      expect(name.left).toBeGreaterThanOrEqual(card.left);
      expect(name.right).toBeLessThanOrEqual(card.right);
      for (const knob of knobs)
        expect(
          name.right <= knob.left ||
            name.left >= knob.right ||
            name.bottom <= knob.top ||
            name.top >= knob.bottom,
        ).toBe(true);
    }
  });
