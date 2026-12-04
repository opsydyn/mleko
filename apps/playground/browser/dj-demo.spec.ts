import { test, expect, type Page } from "@playwright/test";

// The demo loads two synthesised tracks and starts mixing on the DJ desk.
async function startDemo(page: Page) {
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
  await expect(
    page.locator("#dj-desk").getByRole("button", { name: "Pause deck A" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Player", exact: true }).click();
  return demo;
}

test("the Player's Play key takes deck A from the demo, with A alone on air", async ({ page }) => {
  const demo = await startDemo(page);
  const desk = page.locator("#dj-desk");
  // The dials shape what is heard and leave the demo running.
  await page.getByRole("slider", { name: "Level" }).press("ArrowDown");
  await expect(demo).toHaveAttribute("data-demo", "running");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(demo).toHaveAttribute("data-demo", "idle");
  await expect(page.locator('.player-key[data-key="Resume"] button')).toHaveAttribute(
    "data-lit",
    "",
  );
  // The desk shows what the Player left: A playing alone, the bass the demo killed back.
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(desk.getByRole("slider", { name: "Crossfader" })).toHaveAttribute(
    "aria-valuenow",
    "0",
  );
  await expect(desk.getByRole("button", { name: "Pause deck A" })).toBeVisible();
  await expect(desk.getByRole("button", { name: "Play deck B" })).toBeVisible();
  for (const side of ["A", "B"])
    await expect(desk.getByRole("slider", { name: `Deck ${side} low` })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
});

test("the Player's Pause key ends the demo in silence", async ({ page }) => {
  const demo = await startDemo(page);
  const desk = page.locator("#dj-desk");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(demo).toHaveAttribute("data-demo", "idle");
  // Nothing the demo scheduled plays on after it has been stopped.
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(desk.getByRole("button", { name: "Play deck A" })).toBeVisible();
  await expect(desk.getByRole("button", { name: "Play deck B" })).toBeVisible();
  await expect(desk.getByRole("slider", { name: "Crossfader" })).toHaveAttribute(
    "aria-valuenow",
    "0",
  );
});
