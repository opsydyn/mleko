import { test, expect } from "@playwright/test";

// A case is decoration: it goes round the transport, brings the panel that suits it, and
// leaves every control where it was and working.
test("a case goes round the transport, and comes off again", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 1100 });
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Ready");
  const transport = page.getByRole("group", { name: "Transport" });
  const player = page.getByRole("group", { name: "Player" });
  await expect(player).toHaveCount(0);
  await expect(transport).toHaveAttribute("data-surface-colourway", "Graphite");

  await page.getByLabel("Case", { exact: true }).selectOption("Stack");
  await expect(player).toHaveAttribute("data-mod-covering", "Vinyl");
  await expect(player.locator("[data-mod-grille]")).toHaveAttribute("aria-hidden", "true");
  // The grille is told how loud the music is, so it has somewhere to move from.
  await expect(player.locator("[data-mod-grille]")).toHaveAttribute("data-mod-driven", "");
  await expect(transport).toHaveAttribute("data-surface-colourway", "Cream");
  // The controls are the same ones, inside it.
  await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(player.getByRole("slider", { name: "Level" })).toBeVisible();
  // Nothing of the case sits over a control: a click would still reach each one.
  // A trial click fails if something else would receive the pointer.
  await player.getByRole("button", { name: "Pause" }).click({ trial: true });
  await player.getByRole("slider", { name: "Level" }).click({ trial: true });

  await page.getByLabel("Case", { exact: true }).selectOption("FlightCase");
  await expect(player).toHaveAttribute("data-mod-trim", "Extrusion");
  await expect(transport).toHaveAttribute("data-surface-colourway", "Signal");

  await page.getByLabel("Case", { exact: true }).selectOption("None");
  await expect(player).toHaveCount(0);
  await expect(transport).toBeVisible();
});
