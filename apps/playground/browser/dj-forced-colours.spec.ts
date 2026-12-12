import { expect, test, type Page } from "@playwright/test";

// With the user's colours forced (Windows High Contrast and its like) a browser takes
// every gradient and shadow, which is all a desk's controls are drawn with. Each keeps a
// line round it in one of the user's colours, so a wheel, a pad, a key and a fader's track
// are all still there to be found; and what is chosen or lit is told by the highlight,
// with figures on it that can be read.

const start = async (page: Page, width: number, height: number) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize({ width, height });
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
};

// For each control under `root`: its name, and how many of its parts are drawn with a line.
const lined = (page: Page, root: string) =>
  page.evaluate((selector) => {
    const line = (element: Element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return (
        style.display !== "none" &&
        style.visibility === "visible" &&
        style.borderTopStyle === "solid" &&
        parseFloat(style.borderTopWidth) >= 0.9 &&
        style.borderTopColor !== "rgba(0, 0, 0, 0)" &&
        box.width > 4 &&
        box.height > 4
      );
    };
    const controls = document.querySelectorAll(
      `${selector} :is(button, [role=button], [role=slider], [role=spinbutton], label)`,
    );
    return [...controls]
      .filter((control) => control.getBoundingClientRect().width > 0)
      .map((control) => ({
        name:
          control.getAttribute("aria-label") ??
          control.textContent?.trim().slice(0, 30) ??
          control.tagName,
        role: control.getAttribute("role") ?? control.tagName.toLowerCase(),
        lines: [control, ...control.querySelectorAll("*")].filter(line).length,
      }));
  }, root);

// How far apart two colours are in lightness, as a contrast ratio from 1 to 21.
const contrast = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const paint = (colour: string) => {
        const canvas = new OffscreenCanvas(1, 1);
        const context = canvas.getContext("2d")!;
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
        const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
        const linear = (channel: number) => {
          const share = channel / 255;
          return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(red!) + 0.7152 * linear(green!) + 0.0722 * linear(blue!);
      };
      const style = getComputedStyle(element);
      const [ink, ground] = [paint(style.color), paint(style.backgroundColor)];
      return (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05);
    });

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`every control on a DJ desk ${width} wide keeps a line round it in forced colours`, async ({
    page,
  }) => {
    await start(page, width, height);
    const controls = await lined(page, ".dj-desk");
    // Two decks of a wheel, pads, keys and faders, and a mixer between them.
    expect(controls.length).toBeGreaterThan(60);
    expect(controls.filter((control) => control.lines === 0)).toEqual([]);
    // A wheel is two rings: its rim and its hub.
    const wheels = controls.filter((control) => control.role === "spinbutton");
    expect(wheels).toHaveLength(2);
    for (const wheel of wheels) expect(wheel.lines).toBeGreaterThanOrEqual(2);
  });
}

test("what is chosen or lit on a DJ desk is in the highlight, and can be read on it", async ({
  page,
}) => {
  await start(page, 1440, 900);
  const desk = page.locator(".dj-desk");
  // The key of the program in play: its number on the highlight, not blanked by it.
  const chosen = ".dj-desk [data-chosen]";
  await expect(page.locator(chosen).first()).toBeVisible();
  expect(await contrast(page, chosen)).toBeGreaterThan(4.5);
  // A display's figures are in the text colour, as its captions are.
  const figure = desk.locator("path[data-lit]").first();
  const [fill, text] = await figure.evaluate((segment) => [
    getComputedStyle(segment).fill,
    getComputedStyle(document.body).color,
  ]);
  expect(fill).toBe(text);
  // A pad holding a cue is filled; an empty one beside it is not.
  await desk.getByRole("button", { name: /^Deck A hot cue 2/ }).click();
  const set = desk.locator(".dj-pad[data-set]").first();
  await expect(set).toBeVisible();
  const fills = await desk.locator(".dj-pad").evaluateAll((pads) =>
    pads.slice(0, 3).map((pad) => {
      const cap = [...pad.querySelectorAll("*")].find(
        (part) => getComputedStyle(part).borderTopStyle === "solid",
      )!;
      return getComputedStyle(cap).backgroundColor;
    }),
  );
  expect(fills[1]).not.toBe(fills[0]);
  expect(fills[2]).toBe(fills[0]);
  // The wheel throws no shadow on a ground it is only drawn on.
  expect(
    await desk
      .locator(".dj-jog")
      .first()
      .evaluate((jog) => getComputedStyle(jog).filter),
  ).toBe("none");
});

test("the chosen program key on a Rack's Milk can be read in forced colours", async ({ page }) => {
  await start(page, 1440, 900);
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  const chosen = '[role="group"][aria-label="Milk A programs"] [data-chosen]';
  await expect(page.locator(chosen)).toBeVisible();
  expect(await contrast(page, chosen)).toBeGreaterThan(4.5);
});
