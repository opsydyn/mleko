import { test, expect, type Page } from "@playwright/test";

// A choice on the Player's setup panel: open it, press the switch's printed position, close it.
const dress = async (page: Page, label: string, option: string) => {
  const setup = page.getByRole("button", { name: "Player setup" });
  await setup.click();
  await page
    .getByRole("slider", { name: label, exact: true })
    .getByText(option, { exact: true })
    .click();
  await setup.click();
};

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

  await dress(page, "Case", "Stack");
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

  await dress(page, "Case", "Flight case");
  await expect(player).toHaveAttribute("data-mod-trim", "Extrusion");
  await expect(transport).toHaveAttribute("data-surface-colourway", "Signal");

  await dress(page, "Case", "No case");
  await expect(player).toHaveCount(0);
  await expect(transport).toBeVisible();
});
