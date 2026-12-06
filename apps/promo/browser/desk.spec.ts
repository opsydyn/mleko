import { expect, test, type Page } from "@playwright/test";

// The built site in Chrome. What only a browser can show: that the desk's islands, each
// its own Effect UI root, share one registry, so a control in one moves the others.

// PROMO_SHOTS names a folder to write screenshots into, for a person to look at.
const shots = process.env.PROMO_SHOTS;
const shot = async (page: Page, name: string, fullPage = false) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage });
};

const watched = (page: Page) => {
  const errors: Array<string> = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
};
// A display's digits are drawn, so each readout says its value in its label.
const bpm = (page: Page) => page.locator("header").getByRole("img", { name: /^BPM/ });
// Islands below the fold start when they are scrolled to.
const hydrated = async (page: Page) => {
  // An island has no box of its own, so the page scrolls to what it holds. Asked of the
  // element itself, since the header's readout is not shown on a phone.
  for (const island of await page.locator("astro-island").all()) {
    await island.evaluate((element) =>
      element.firstElementChild?.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    // Long enough for the browser to report the island as seen.
    await page.waitForTimeout(120);
  }
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0, { timeout: 15_000 });
};

test("the mixer's tempo knob moves the header's display and the deck's", async ({ page }) => {
  const errors = watched(page);
  await page.goto("/");
  await hydrated(page);
  const knob = page.getByRole("slider", { name: "Tempo" });
  await expect(knob).toHaveAttribute("aria-valuetext", "124.0 BPM");
  await expect(bpm(page)).toHaveAttribute("aria-label", "BPM 124.0");
  await knob.focus();
  await page.keyboard.press("ArrowUp");
  await expect(knob).not.toHaveAttribute("aria-valuetext", "124.0 BPM");
  const reading = String(await knob.getAttribute("aria-valuetext")).replace(" BPM", "");
  await expect(bpm(page)).toHaveAttribute("aria-label", `BPM ${reading}`);
  await expect(
    page.getByRole("group", { name: "Deck A display" }).getByRole("img", { name: /^BPM/ }),
  ).toHaveAttribute("aria-label", `BPM ${reading}`);
  expect(errors).toEqual([]);
});

test("Play on the deck runs the pads' switch, and the loop moves for every island", async ({
  page,
}) => {
  const errors = watched(page);
  await page.goto("/");
  await hydrated(page);
  const transport = page.getByRole("slider", { name: "Transport" });
  const platter = page.getByRole("spinbutton", { name: "Deck A platter" });
  const before = await platter.getAttribute("aria-valuetext");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(transport).toHaveAttribute("aria-valuetext", "Run");
  // At 124 beats a minute the next beat is under half a second away.
  await expect(platter).not.toHaveAttribute("aria-valuetext", String(before));
  await shot(page, "desk-running");
  // The pads' switch stops the deck, from the other island.
  await transport.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(transport).toHaveAttribute("aria-valuetext", "Stop");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  // A cue pad moves the deck's loop to its bar.
  await page.getByRole("button", { name: "Cue bar 3" }).click();
  await expect(platter).toHaveAttribute("aria-valuetext", "Bar 3.1");
  expect(errors).toEqual([]);
});

test("the pages read whole at a desk and on a phone", async ({ page }) => {
  const errors = watched(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ultra-effect");
  await expect(page.getByRole("link", { name: "Open Mleko" }).first()).toHaveAttribute(
    "href",
    "https://mleko.opsydyn.xyz/",
  );
  await shot(page, "home-top");
  await hydrated(page);
  await shot(page, "home-full", true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await hydrated(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await shot(page, "home-phone", true);
  expect(errors).toEqual([]);
});

test("an address with no page gets the site's own 404", async ({ page }) => {
  await page.goto("/404.html");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Nothing is at this address");
  await expect(page.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
  await shot(page, "not-found");
});
