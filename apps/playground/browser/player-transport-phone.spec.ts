import { expect, test, type Page } from "@playwright/test";

// On a phone the Player's panel is taller than the screen, and its transport was at the
// foot of it: to play a track, a thumb first had to scroll the picture away. The keys now
// stand straight under the scrubber, as they do on a portable player, so the picture, the
// track's position and Play are all on the first screen.

const look = (page: Page) =>
  page.evaluate(() => {
    const box = (element: Element | null) => {
      const { left, top, right, bottom, width, height } = element!.getBoundingClientRect();
      return { left, top, right, bottom, width, height };
    };
    return {
      window: { width: innerWidth, height: innerHeight },
      scrolled: scrollY,
      picture: box(document.querySelector("main > canvas")),
      scrubber: box(document.querySelector('[role="slider"][aria-label^="Track position"]')),
      // The keys drawn: one given way on a narrow phone has no box.
      keys: [...document.querySelectorAll(".player-key button")]
        .filter((key) => key.getClientRects().length > 0)
        .map((key) => ({
          name: key.getAttribute("aria-label"),
          ...box(key),
        })),
      title: box(document.querySelector(".player-now")),
      sources: box(document.querySelector(".player-sources")),
    };
  });

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [320, 568],
] as const) {
  test(`a Player on a ${width}×${height} phone has its transport on the first screen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".player-keys")).toBeVisible();
    const seen = await look(page);
    expect(seen.scrolled).toBe(0);
    // On the narrowest, Step gives way, so that every key left is big enough to press.
    expect(seen.keys.map((key) => key.name)).toEqual(
      width < 380
        ? ["Previous track", "Reset", "Pause", "Resume", "Next track"]
        : ["Previous track", "Reset", "Pause", "Resume", "Step", "Next track"],
    );
    for (const key of seen.keys) {
      // Wholly on the screen without a scroll, with a little of the panel under it.
      expect(key.top).toBeGreaterThanOrEqual(seen.scrubber.bottom);
      expect(key.bottom).toBeLessThanOrEqual(seen.window.height - 8);
      expect(key.left).toBeGreaterThanOrEqual(0);
      expect(key.right).toBeLessThanOrEqual(seen.window.width);
      // Room for a finger.
      expect(key.width).toBeGreaterThanOrEqual(44);
      expect(key.height).toBeGreaterThanOrEqual(44);
    }
    // The picture keeps most of what is above them.
    expect(seen.picture.height).toBeGreaterThan(seen.window.height * 0.4);
    // What is playing, and where to load it from, follow under the keys.
    const foot = Math.max(...seen.keys.map((key) => key.bottom));
    expect(seen.title.top).toBeGreaterThanOrEqual(foot);
    expect(seen.sources.top).toBeGreaterThanOrEqual(seen.title.bottom - 1);
  });
}

test("on a phone the keyboard reaches the Player's transport where it is drawn", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("slider", { name: /^Track position/ }).focus();
  await page.keyboard.press("Tab");
  // Straight from the scrubber to the keys under it, not to the memory further down.
  expect(await page.evaluate(() => document.activeElement?.closest(".player-keys") !== null)).toBe(
    true,
  );
});

test("a Player with room for it keeps its transport on the line a hand reaches for", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator(".player-keys")).toBeVisible();
  const seen = await look(page);
  // Under what is playing, beside the slots: as it was.
  const top = Math.min(...seen.keys.map((key) => key.top));
  expect(top).toBeGreaterThanOrEqual(seen.title.bottom - 1);
  expect(seen.keys[0]!.left).toBeGreaterThan(seen.sources.right);
});
