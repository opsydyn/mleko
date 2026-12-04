import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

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

  const nowPlaying = page.locator("#now-playing");
  await expect(nowPlaying).toContainText("First Light");

  await theme.click();
  await expect(main).toHaveAttribute("data-skin", "Mleko");
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  await expect(colourway).toHaveValue("Cream");
  await expect(finish).toHaveValue("Matte");
  await expect(main).toHaveCSS("background-color", "rgb(9, 8, 7)");
  // The picture takes the theme's own preset.
  await expect(page.getByRole("status")).toHaveText("Loaded Mleko.milk");
  await expect(nowPlaying).toContainText("Mleko.milk");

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
  await expect(nowPlaying).toContainText("Mleko.milk");

  // Off again, the panel and the picture go back to how they were before the theme.
  await page.getByRole("button", { name: "Mleko theme" }).click();
  await expect(main).toHaveAttribute("data-skin", "Standard");
  await expect(colourway).toHaveValue("Graphite");
  await expect(finish).toHaveValue("Brushed");
  await expect(nowPlaying).toContainText("First Light");
  await page.reload();
  await expect(main).toHaveAttribute("data-skin", "Standard");
});

test("a preset the user chose stays whatever the theme", async ({ page }) => {
  await page.goto("/");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.getByLabel("MilkDrop preset").setInputFiles({
    name: "chosen.milk",
    mimeType: "text/plain",
    buffer: Buffer.from(readFileSync(new URL("../src/demo/afterglow.milk", import.meta.url))),
  });
  await expect(status).toHaveText("Loaded chosen.milk");
  await page.getByRole("button", { name: "Mleko theme" }).click();
  await expect(page.locator("main")).toHaveAttribute("data-skin", "Mleko");
  // Loading the theme's preset takes a fraction of this; nothing comes.
  await page.waitForTimeout(1_000);
  await expect(status).toHaveText("Loaded chosen.milk");
  await expect(page.locator("#now-playing")).toContainText("chosen.milk");
});

test("with the theme on, the demo plays the Mleko preset on deck A", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Mleko theme" }).click();
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
  const desk = page.locator("#dj-desk");
  await expect(desk.getByTitle("Mleko.milk")).toBeVisible();
  await expect(desk.getByTitle("Afterglow.milk")).toBeVisible();
});
