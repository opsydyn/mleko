import { test, expect } from "@playwright/test";

test("the wordmark switches the Mleko theme, which dresses the Player and lasts a reload", async ({
  page,
}) => {
  await page.goto("/");
  const main = page.locator("main");
  const theme = page.getByRole("button", { name: "Mleko theme" });
  const colourway = page.getByLabel("Panel colourway");
  const finish = page.getByLabel("Panel finish");
  await expect(main).toHaveAttribute("data-skin", "Standard");
  await expect(theme).toHaveAttribute("aria-pressed", "false");
  await expect(colourway).toHaveValue("Graphite");

  await theme.click();
  await expect(main).toHaveAttribute("data-skin", "Mleko");
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  await expect(colourway).toHaveValue("Cream");
  await expect(finish).toHaveValue("Matte");
  await expect(main).toHaveCSS("background-color", "rgb(9, 8, 7)");

  // The desk takes the theme too: cream for deck A, orange for B and the mixer.
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const desk = page.locator(".dj-desk");
  await expect(desk).toBeVisible();
  // A colour variable as the browser resolves it, however the build has written it.
  const colourOf = (name: string) =>
    desk.evaluate((el, name) => {
      const probe = el.appendChild(document.createElement("i"));
      probe.style.color = `var(${name})`;
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    }, name);
  expect(await colourOf("--dj-a")).toBe("rgb(250, 237, 218)");
  expect(await colourOf("--dj-b")).toBe("rgb(255, 85, 0)");
  expect(await colourOf("--knob-accent")).toBe("rgb(255, 85, 0)");

  await page.reload();
  await expect(main).toHaveAttribute("data-skin", "Mleko");
  await expect(colourway).toHaveValue("Cream");

  // Off again, the panel goes back to how it was before the theme.
  await page.getByRole("button", { name: "Mleko theme" }).click();
  await expect(main).toHaveAttribute("data-skin", "Standard");
  await expect(colourway).toHaveValue("Graphite");
  await expect(finish).toHaveValue("Brushed");
  await page.reload();
  await expect(main).toHaveAttribute("data-skin", "Standard");
});
