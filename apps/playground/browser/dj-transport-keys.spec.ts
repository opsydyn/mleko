import { expect, test } from "@playwright/test";

// Cue and Play are the keys a DJ's thumb lives on. In the row at the foot of a deck's card
// they were 15px across on a phone and 23px on a tablet on its side: the smallest keys on
// the desk. An upright desk now stands them by the platter's lower left, where a disc
// player has them and its round leaves a corner, and a low desk keeps them at the foot at
// a size that does not follow its unit down. The Match key's legend ran out of its cap on
// a phone; with the two gone from its row it is as wide as its legend.
for (const [width, height, layout, least, place] of [
  [390, 664, "Tall", 28, "platter"],
  [390, 844, "Tall", 28, "platter"],
  [360, 640, "Tall", 28, "platter"],
  [1024, 768, "Square", 32, "platter"],
  [820, 1180, "Square", 40, "platter"],
  [844, 390, "Low", 28, "foot"],
  [667, 375, "Low", 28, "foot"],
  [1440, 900, "Wide", 40, "foot"],
] as const)
  test(`a ${layout} DJ desk ${width} by ${height} has Cue and Play ${least}px across or more, by the ${place}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const demo = page.locator("#demo");
    await demo.click();
    await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
    const desk = page.locator(".dj-desk");
    await expect(desk).toHaveAttribute("data-layout", layout);
    // The desk is drawn once it has measured its space and set its unit.
    await expect
      .poll(() => desk.evaluate((element) => getComputedStyle(element).getPropertyValue("--u")))
      .toMatch(/px$/);

    for (const side of ["A", "B"]) {
      const drawn = await page.locator(`.dj-transport[data-side="${side}"]`).evaluate((card) => {
        const box = (element: Element) => element.getBoundingClientRect();
        const named = (start: string) =>
          [...card.querySelectorAll("button")].find((button) =>
            (button.getAttribute("aria-label") ?? "").startsWith(start),
          )!;
        const cue = named("Cue deck");
        const play = named("Pause deck") ?? named("Play deck");
        const match = named("Match deck");
        const jog = box(card.querySelector(".dj-jog")!);
        const others = [
          ...card.querySelectorAll("button, [role=slider], [role=radiogroup]"),
        ].filter(
          (element) =>
            box(element).width > 0 &&
            !card.querySelector(".dj-jog")!.contains(element) &&
            element !== cue &&
            element !== play,
        );
        // Two rounds are clear of each other when their centres are their radii apart.
        const apart = (round: DOMRect) =>
          Math.hypot(
            (round.left + round.right) / 2 - (jog.left + jog.right) / 2,
            (round.top + round.bottom) / 2 - (jog.top + jog.bottom) / 2,
          ) -
          jog.width / 2 -
          round.width / 2;
        const touching = (key: DOMRect) =>
          others.filter((other) => {
            const there = box(other);
            return (
              Math.min(key.right, there.right) - Math.max(key.left, there.left) > 0.5 &&
              Math.min(key.bottom, there.bottom) - Math.max(key.top, there.top) > 0.5
            );
          }).length;
        const whole = box(card);
        return [cue, play].map((key) => {
          const here = box(key);
          return {
            across: Math.min(here.width, here.height),
            clearOfPlatter: apart(here),
            touching: touching(here),
            onCard:
              here.left >= whole.left &&
              here.right <= whole.right &&
              here.top >= whole.top &&
              here.bottom <= whole.bottom,
            // Left of the platter's middle and no lower than it, or under it at the foot.
            place:
              here.top >= jog.bottom
                ? "foot"
                : here.right <= jog.left + jog.width / 2
                  ? "platter"
                  : "elsewhere",
            legendRunsOut: match.scrollWidth - match.clientWidth,
          };
        });
      });
      for (const key of drawn) {
        expect(key.across).toBeGreaterThanOrEqual(least);
        expect(key.clearOfPlatter).toBeGreaterThanOrEqual(0);
        expect(key).toMatchObject({ touching: 0, onCard: true, place });
        expect(key.legendRunsOut).toBeLessThanOrEqual(0);
      }
    }

    // They are the same keys wherever they stand: Play holds the deck, and starts it again.
    await desk.getByRole("button", { name: "Pause deck A" }).click();
    await expect(desk.getByRole("button", { name: "Play deck A" })).toBeVisible();
    await desk.getByRole("button", { name: "Play deck A" }).click();
    await expect(desk.getByRole("button", { name: "Pause deck A" })).toBeVisible();
  });
