import { expect, test } from "@playwright/test";

// A hot cue is found on the deck's waveform as it is on its pad: a mark in the pad's colour
// at the place the cue holds.
for (const screen of [
  { name: "a laptop", width: 1440, height: 900 },
  { name: "a phone on its side", width: 667, height: 375 },
] as const)
  test(`a hot cue set on ${screen.name} is marked on its deck's waveform, in its pad's colour`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await page.goto("/");
    const demo = page.locator("#demo");
    await demo.click();
    await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
    const desk = page.locator("#dj-desk");
    // Let the track run a little way in, then hold it there: the deck is now the DJ's.
    await page.waitForTimeout(1500);
    await desk.getByRole("button", { name: "Pause deck A" }).click();
    await expect(desk.getByRole("button", { name: "Play deck A" })).toBeVisible();

    const wave = desk.getByRole("slider", { name: "Deck A position" });
    const marks = wave.locator('[data-part="mark"]');
    await expect(marks).toHaveCount(0);
    await desk.getByRole("button", { name: /^Deck A hot cue 3/ }).click();
    await expect(marks).toHaveCount(1);
    // Deck B's waveform is not marked by deck A's cue.
    await expect(
      desk.getByRole("slider", { name: "Deck B position" }).locator('[data-part="mark"]'),
    ).toHaveCount(0);

    const drawn = await wave.evaluate((bar) => {
      const box = bar.getBoundingClientRect();
      const mark = bar.querySelector<HTMLElement>('[data-part="mark"]')!;
      const line = mark.getBoundingClientRect();
      const tab = mark.firstElementChild!;
      const flag = tab.getBoundingClientRect();
      return {
        // Where the cue is, as a share of the track, against where the track stands.
        at: Number(getComputedStyle(mark).getPropertyValue("--waveform-mark-at")),
        now: Number(bar.getAttribute("aria-valuenow")) / 100,
        colour: getComputedStyle(tab).backgroundColor,
        // The line runs the bar's height, and its tab hangs whole inside the bar's top.
        tall: line.height >= box.height - 4,
        inside: flag.left >= box.left - 0.5 && flag.right <= box.right + 0.5,
        centred: Math.abs((flag.left + flag.right) / 2 - (line.left + line.right) / 2) < 0.6,
        hung: Math.abs(flag.top - line.top) < 0.6,
      };
    });
    // Set where the track was held, in the third pad's yellow.
    expect(drawn.at).toBeGreaterThan(0);
    expect(Math.abs(drawn.at - drawn.now)).toBeLessThan(0.011);
    expect(drawn).toMatchObject({
      colour: "rgb(244, 204, 86)",
      tall: true,
      inside: true,
      centred: true,
      hung: true,
    });

    // Cleared from its pad, the cue leaves the waveform too.
    await desk.getByRole("button", { name: "Clear a hot cue on deck A" }).click();
    await desk.getByRole("button", { name: /^Deck A hot cue 3/ }).click();
    await expect(marks).toHaveCount(0);
  });
