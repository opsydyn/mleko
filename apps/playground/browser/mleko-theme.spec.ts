import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";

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
  await expect(colourway).toHaveAttribute("aria-valuetext", "Graphite");

  const nowPlaying = page.locator("#now-playing");
  await expect(nowPlaying).toContainText("Afterglow.milk");

  await theme.click();
  await expect(main).toHaveAttribute("data-skin", "Mleko");
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  await expect(colourway).toHaveAttribute("aria-valuetext", "Cream");
  await expect(finish).toHaveAttribute("aria-valuetext", "Matte");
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
  await expect(colourway).toHaveAttribute("aria-valuetext", "Cream");
  await expect(nowPlaying).toContainText("Mleko.milk");

  // Off again, the panel and the picture go back to how they were before the theme.
  await page.getByRole("button", { name: "Mleko theme" }).click();
  await expect(main).toHaveAttribute("data-skin", "Standard");
  await expect(colourway).toHaveAttribute("aria-valuetext", "Graphite");
  await expect(finish).toHaveAttribute("aria-valuetext", "Brushed");
  await expect(nowPlaying).toContainText("Afterglow.milk");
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
  await expect(desk.getByTitle("First Light.milk")).toBeVisible();
});

test("with the theme on, a case keeps the cream panel and wears the brand's colours", async ({
  page,
}) => {
  await page.goto("/");
  const colourway = page.getByLabel("Panel colourway");
  const finish = page.getByLabel("Panel finish");
  const badge = page.locator("[data-mod-badge]");
  // Without the theme the tape echo brings its teal panel and its yellowed enamel.
  await dress(page, "Case", "Tape echo");
  await expect(colourway).toHaveAttribute("aria-valuetext", "Teal");
  await expect(badge).toHaveCSS("color", "rgb(242, 220, 164)");

  await page.getByRole("button", { name: "Mleko theme" }).click();
  await expect(colourway).toHaveAttribute("aria-valuetext", "Cream");
  await expect(badge).toHaveCSS("color", "rgb(250, 237, 218)");
  // The beat lamp is lit orange: its colour as the browser resolves it.
  const lamp = await page.locator("[data-mod-pilot]").evaluate((el) => {
    const probe = el.appendChild(document.createElement("i"));
    probe.style.color = "var(--mod-pilot)";
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  expect(lamp).toBe("rgb(255, 85, 0)");

  // Another case while the theme is on still sits round the cream panel...
  await dress(page, "Case", "Hi-fi");
  await expect(colourway).toHaveAttribute("aria-valuetext", "Cream");
  await expect(finish).toHaveAttribute("aria-valuetext", "Matte");
  // ...and with the theme off, the panel is the one the hi-fi brought.
  await page.getByRole("button", { name: "Mleko theme" }).click();
  await expect(colourway).toHaveAttribute("aria-valuetext", "Silver");
  await expect(finish).toHaveAttribute("aria-valuetext", "Brushed");
});

test("Disco takes the theme: the brand's black behind the picture, cream on its controls", async ({
  page,
}) => {
  await page.goto("/");
  const program = page.locator(".dj-program");
  const back = page.getByRole("button", { name: "DJ desk" });
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await page.getByRole("button", { name: "Disco mode" }).click();
  await expect(program).toHaveCSS("background-color", "rgb(5, 7, 6)");
  await expect(back).toHaveCSS("color", "rgb(236, 239, 234)");
  await back.click();

  await page.getByRole("button", { name: "Mleko theme" }).click();
  await page.getByRole("button", { name: "Disco mode" }).click();
  await expect(program).toHaveCSS("background-color", "rgb(5, 4, 3)");
  await expect(back).toHaveCSS("color", "rgb(250, 237, 218)");
  await expect(page.locator("#disco-dock")).toHaveCSS(
    "border-top-color",
    "rgba(250, 237, 218, 0.2)",
  );
});

test("the Mleko picture keeps its own warm white, untinted by the classic hue", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Mleko theme" }).click();
  await expect(page.getByRole("status")).toHaveText("Loaded Mleko.milk");
  // A preset without its own composite is tinted by MilkDrop's drifting corner hues:
  // green over red early on, then blue over green. Its light, leaving out the orange
  // dot, keeps red at or above green and green at or above blue, give or take a step.
  for (const wait of [1_000, 2_000, 4_000]) {
    await page.waitForTimeout(wait);
    const img = PNG.sync.read(await page.locator("canvas").first().screenshot());
    let red = 0,
      green = 0,
      blue = 0,
      lit = 0;
    for (let i = 0; i < img.data.length; i += 4) {
      const [r, g, b] = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
      if (r + g + b < 150 || g < 0.6 * r) continue;
      red += r;
      green += g;
      blue += b;
      lit++;
    }
    expect(lit).toBeGreaterThan(1_000);
    expect(red / lit).toBeGreaterThanOrEqual(green / lit - 2);
    expect(green / lit).toBeGreaterThanOrEqual(blue / lit - 2);
  }
});
