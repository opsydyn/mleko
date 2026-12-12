import { expect, test, type Page } from "@playwright/test";

// A Milk's panel is a fifth of the rack's width: 66 to 72px on a phone. Ten program keys
// across it were 10px each. There it has two keys that step through the memory, and the
// number of the program in play over them; a wider rack keeps its ten.
const openRack = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  await expect(page.locator("main")).toHaveAttribute("data-view", "Rack");
  return page.locator('[data-rack-module="milk-a"]');
};

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [320, 568],
] as const)
  test(`on a phone ${width} wide each Milk has two skip keys a finger can find, and its number`, async ({
    page,
  }) => {
    const milk = await openRack(page, width, height);
    await expect(milk.locator("[data-keys]")).toHaveAttribute("data-keys", "Skip");
    for (const module of ["milk-a", "milk-b", "milk-c"]) {
      const drawn = await page.locator(`[data-rack-module="${module}"]`).evaluate((panel) => {
        const box = (element: Element) => element.getBoundingClientRect();
        const whole = box(panel);
        const keys = [...panel.querySelectorAll("[data-program-skip] button")].map(box);
        const figure = box(panel.querySelector("[data-program-figure]")!);
        // What stands under the keys: the first socket, and the mark printed over it.
        const under = [
          ...panel.querySelector("[data-keys]")!.nextElementSibling!.querySelectorAll("*"),
        ]
          .map(box)
          .filter((each) => each.height > 0);
        return {
          count: keys.length,
          least: Math.min(...keys.flatMap((key) => [key.width, key.height])),
          inside: [...keys, figure].every(
            (each) =>
              each.left >= whole.left &&
              each.right <= whole.right &&
              each.top >= whole.top &&
              each.bottom <= whole.bottom,
          ),
          apart: keys[1]!.left - keys[0]!.right,
          figureOver: keys[0]!.top - figure.bottom,
          clearBelow:
            Math.min(...under.map((each) => each.top)) - Math.max(...keys.map((key) => key.bottom)),
          spills: panel.scrollHeight - panel.clientHeight,
        };
      });
      expect(drawn.count).toBe(2);
      expect(drawn.least).toBeGreaterThanOrEqual(24);
      expect(drawn.inside).toBe(true);
      expect(drawn.apart).toBeGreaterThanOrEqual(3);
      expect(drawn.figureOver).toBeGreaterThanOrEqual(2);
      expect(drawn.clearBelow).toBeGreaterThanOrEqual(3);
      expect(drawn.spills).toBeLessThanOrEqual(0);
    }

    // Next loads the program after the one in play, and the number follows it.
    const figure = milk.locator("[data-program-figure] [data-program-number]");
    const next = milk.getByRole("button", { name: /^Next program/ });
    const before = (await figure.textContent())!;
    const leads = (await next.getAttribute("aria-label"))!.match(/, (\d\d) /)![1]!;
    expect(leads).not.toBe(before);
    await next.click();
    await expect(figure).toHaveText(leads);
    await milk.getByRole("button", { name: /^Previous program/ }).click();
    await expect(figure).toHaveText(before);
  });

for (const [width, height] of [
  [820, 1180],
  [1440, 900],
] as const)
  test(`a rack ${width} wide keeps each Milk's ten program keys`, async ({ page }) => {
    const milk = await openRack(page, width, height);
    await expect(milk.locator("[data-keys]")).toHaveAttribute("data-keys", "Ten");
    await expect(
      milk.getByRole("group", { name: "Milk A programs" }).getByRole("button"),
    ).toHaveCount(10);
    await expect(milk.locator("[data-program-skip]")).toHaveCount(0);
  });
