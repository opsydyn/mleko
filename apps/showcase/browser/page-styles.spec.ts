import { expect, test } from "@playwright/test";

// A static page must arrive dressed even if the live examples never mount.
test.use({ javaScriptEnabled: false });

test("the overview loads its grid and keyboard focus styles before hydration", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("display", "grid");
  const first = page.getByRole("heading", { level: 2 }).first();
  await expect(first).toHaveCSS("margin-top", "20px");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toHaveCSS("outline-width", "2px");
  await expect(skip).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("nav ul")).toHaveCSS("overflow-x", "auto");
});

test("icon sizes and code panel background survive static rendering", async ({ page }) => {
  await page.goto("/icons/");
  const icons = page.locator("main svg");
  await expect(icons.nth(0)).toHaveCSS("width", "48px");
  await expect(icons.nth(1)).toHaveCSS("width", "16px");
  await expect(page.locator("pre.astro-code")).toHaveCSS("background-color", "rgb(23, 24, 27)");
});
