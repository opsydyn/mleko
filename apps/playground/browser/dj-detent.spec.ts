import { expect, test } from "@playwright/test";

// A desk's knob has a detent where it does nothing, and a hand finds it without looking.
// Where the device can vibrate, a control dragged onto its detent gives a short nudge. It
// makes no click: on a desk that would be heard over the mix.
test("a desk knob dragged back onto its detent nudges once, and makes no sound of its own", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const felt: Array<unknown> = [];
    const clicks: Array<string> = [];
    Object.assign(window, { felt, clicks });
    Object.defineProperty(Navigator.prototype, "vibrate", {
      configurable: true,
      value: (pattern: unknown) => {
        felt.push(pattern);
        return true;
      },
    });
    // The library's click is a short square tone: any such tone started is counted.
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (this: OscillatorNode, when?: number) {
      if (this.type === "square") clicks.push(`${this.frequency.value}`);
      return start.call(this, when);
    };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
  const felt = () => page.evaluate(() => (window as unknown as { felt: Array<unknown> }).felt);

  const knob = page.getByRole("slider", { name: "Deck A high" });
  await expect(knob).toHaveAttribute("aria-valuetext", "+0.0 dB");
  const box = (await knob.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  // Off the detent: nothing is felt on the way out.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 30, { steps: 6 });
  await expect(knob).not.toHaveAttribute("aria-valuetext", "+0.0 dB");
  expect(await felt()).toEqual([]);
  // Back onto it: one short nudge, and no more while it rests there.
  await page.mouse.move(x, y, { steps: 6 });
  await expect(knob).toHaveAttribute("aria-valuetext", "+0.0 dB");
  await expect.poll(felt).toEqual([8]);
  await page.mouse.move(x, y + 1);
  await page.mouse.up();
  expect(await felt()).toEqual([8]);

  // A switch nudges at each position it is moved to.
  const count = page.getByRole("slider", { name: "Beat count for deck A" });
  await expect(count).toHaveAttribute("aria-valuetext", "1×");
  await count.focus();
  await page.keyboard.press("ArrowRight");
  await expect(count).toHaveAttribute("aria-valuetext", "2×");
  await expect.poll(async () => (await felt()).length).toBe(2);

  // The crossfader has its detent in the middle, and the tempo fader at no change.
  for (const name of ["Crossfader", "Deck A tempo"])
    await expect(page.getByRole("slider", { name })).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { clicks: Array<string> }).clicks),
  ).toEqual([]);
});
