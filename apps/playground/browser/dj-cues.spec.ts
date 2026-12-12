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

// Cues set a moment apart stand closer on a waveform than their tabs are wide, most of
// all on a phone, whose waveform is narrow: the tab of one hid the next. Each now hangs
// its tab a step under the neighbour that crowds it, so every cue's colour shows.
for (const screen of [
  { name: "a laptop", width: 1440, height: 900 },
  { name: "a phone on its side", width: 844, height: 390 },
] as const)
  test(`hot cues set close together on ${screen.name} hang their tabs in steps`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await page.goto("/");
    const demo = page.locator("#demo");
    await demo.click();
    await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
    const desk = page.locator("#dj-desk");
    await page.waitForTimeout(1000);
    await desk.getByRole("button", { name: "Pause deck A" }).click();
    await expect(desk.getByRole("button", { name: "Play deck A" })).toBeVisible();

    const wave = desk.getByRole("slider", { name: "Deck A position" });
    const marks = wave.locator('[data-part="mark"]');
    // Each cue is on the waveform before the next is set.
    const cue = async (pad: number, count: number) => {
      await desk.getByRole("button", { name: new RegExp(`^Deck A hot cue ${pad}`) }).click();
      await expect(marks).toHaveCount(count);
    };
    // Three cues where the track is held, and a fourth well on from them.
    await cue(1, 1);
    await cue(2, 2);
    await cue(3, 3);
    const held = Number(await wave.getAttribute("aria-valuenow"));
    await wave.focus();
    for (let step = 0; step < 40; step++) await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => Number(await wave.getAttribute("aria-valuenow")))
      .toBeGreaterThan(held + 30);
    await cue(4, 4);

    const tabs = () =>
      wave.evaluate((bar) => {
        const box = bar.getBoundingClientRect();
        return [...bar.querySelectorAll('[data-part="mark"]')].map((mark) => {
          const tab = mark.firstElementChild!;
          const drawn = tab.getBoundingClientRect();
          return {
            colour: getComputedStyle(tab).backgroundColor,
            left: drawn.left - box.left,
            top: Math.round(drawn.top - box.top),
            inside: drawn.bottom <= box.bottom + 0.5,
          };
        });
      });
    await expect.poll(async () => (await tabs()).map(({ top }) => top)).toEqual([0, 4, 8, 0]);
    const drawn = await tabs();
    // The three at one place are in their pads' order and colours, each seen under the last.
    expect(drawn.slice(0, 3).map(({ colour }) => colour)).toEqual([
      "rgb(255, 98, 101)",
      "rgb(255, 166, 80)",
      "rgb(244, 204, 86)",
    ]);
    expect(Math.abs(drawn[2]!.left - drawn[0]!.left)).toBeLessThan(0.6);
    // The fourth has room about it, and every tab is on the bar.
    expect(drawn[3]!.left - drawn[2]!.left).toBeGreaterThan(7);
    expect(drawn.every(({ inside }) => inside)).toBe(true);
  });
