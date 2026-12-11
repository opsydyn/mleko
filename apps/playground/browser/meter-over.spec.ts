import { expect, test } from "@playwright/test";

// A meter's top lamp is its over lamp. A sample at full scale lights it, and it stays lit
// for a second and a half after the last one, though the ladder under it has fallen: a
// clip too short to see on the ladder is still seen.
test("a meter's over lamp is dark on a clean mix, lights when the mix clips, and is held", async ({
  page,
}) => {
  // A desk wide enough to have a meter on each channel as well as the master's two.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
  const master = page.getByRole("meter", { name: "Master left" });
  const deck = page.getByRole("meter", { name: "Deck A level meter" });
  // The demo's mix peaks a little under full scale: nothing is over.
  await expect(master).not.toHaveAttribute("aria-valuetext", "silent");
  await page.waitForTimeout(1500);
  await expect(page.locator(".dj-desk [data-over]")).toHaveCount(0);

  // Every tone control on deck A turned full up: its channel clips, and the master with it.
  for (const band of ["high", "mid", "low"]) {
    await page.getByRole("slider", { name: `Deck A ${band}` }).focus();
    await page.keyboard.press("End");
  }
  await expect(master).toHaveAttribute("data-over", "", { timeout: 15_000 });
  await expect(master).toHaveAttribute("aria-valuetext", /, over$/);
  await expect(deck).toHaveAttribute("data-over", "");
  const lamp = master.locator("[data-over-lamp]");
  await expect(lamp).toHaveCount(1);
  await expect(lamp).toHaveAttribute("data-lit", "");
  // It is the last lamp of the ladder: the loud end.
  expect(
    await lamp.evaluate((element) => element === element.parentElement!.lastElementChild),
  ).toBe(true);
  // Deck B sends nothing to the mix, and its lamp stays out.
  await expect(page.getByRole("meter", { name: "Deck B level meter" })).not.toHaveAttribute(
    "data-over",
    "",
  );

  // The deck is stopped. The ladder falls away under the lamp, which is still lit.
  await page.getByRole("button", { name: "Pause deck A" }).click();
  await expect
    .poll(async () => Number(await master.getAttribute("aria-valuenow")), { intervals: [50] })
    .toBeLessThan(60);
  await expect(master).toHaveAttribute("data-over", "");
  await expect(lamp).toHaveAttribute("data-lit", "");
  // Then it goes out, and the meter says so no longer.
  await expect(master).not.toHaveAttribute("data-over", "", { timeout: 4000 });
  await expect(master).not.toHaveAttribute("aria-valuetext", /over/);
});
