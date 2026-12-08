import { expect, test } from "@playwright/test";

// The Bits story, in Chrome: every screw head is drawn, quiet, and readable with colours forced.
test("draws every screw head, hidden and untouchable", async ({ page }) => {
  await page.goto("/bits/");
  for (const kind of ["Cross", "Slot", "Hex"]) {
    const screws = page.locator(`[data-bits="screws"] [data-screw="${kind}"]`);
    await expect(screws).toHaveCount(3);
    await expect(screws.first()).toHaveAttribute("aria-hidden", "true");
    await expect(screws.first()).toHaveCSS("pointer-events", "none");
  }
});

test("rings each head and draws its recess in the text colour when colours are forced", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/bits/");
  const text = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "CanvasText";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  for (const kind of ["Cross", "Slot", "Hex"]) {
    const drawn = await page
      .locator(`[data-bits="screws"] [data-screw="${kind}"]`)
      .first()
      .evaluate((el) => ({
        border: getComputedStyle(el).borderTopColor,
        recess:
          getComputedStyle(el, "::after").backgroundImage +
          getComputedStyle(el, "::after").backgroundColor,
      }));
    expect(drawn.border).toBe(text);
    expect(drawn.recess).toContain(text);
  }
});
