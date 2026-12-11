import { expect, test, type Page } from "@playwright/test";

// The Surfaces page's two Tickers, built, in Chrome: a line too long for its room, which
// travels to its end and back behind a fade, and one that fits, which stays still. How
// much of the lettering the fade hides is measured where a title is drawn on a desk, in
// the playground; here it is that the page shows both, in each way a reader may ask for.

const long = "A title too long for the room it has travels to its end and back";
const line = (page: Page, which: "long" | "short") =>
  page.locator(`[data-surfaces-line="${which}"] [data-ticker]`);
// Where the line stands in its pane so far through its travel, and whether it is faded.
const held = (page: Page, which: "long" | "short", at: number) =>
  line(page, which).evaluate((pane, progress) => {
    const text = pane.querySelector<HTMLElement>("span")!;
    const [travel] = text.getAnimations();
    travel?.pause();
    if (travel) travel.currentTime = progress * 11_000;
    const [room, drawn] = [pane.getBoundingClientRect(), text.getBoundingClientRect()];
    return {
      left: Math.round(drawn.left - room.left),
      right: Math.round(drawn.right - room.right),
      travels: travel !== undefined,
      faded: getComputedStyle(text).maskImage !== "none",
    };
  }, at);

test("a line too long for its room travels to its end and back, and one that fits stays still", async ({
  page,
}) => {
  // vite preview serves a folder's page only with its trailing slash.
  await page.goto("/surfaces/");
  await expect(line(page, "long")).toHaveAttribute("title", long);
  const start = await held(page, "long", 0);
  // At rest at its start it runs on past the right of its room, behind a fade.
  expect(start.left).toBe(0);
  expect(start.right).toBeGreaterThan(40);
  expect(start).toMatchObject({ travels: true, faded: true });
  // Half way it runs past both, and at its end it has all come in from the right.
  const half = await held(page, "long", 0.5);
  expect(half.left).toBeLessThan(-20);
  expect(half.right).toBeGreaterThan(20);
  const end = await held(page, "long", 1);
  expect(end.right).toBe(0);
  expect(end.left).toBe(-start.right);
  // The line that fits has room over, and is where it was all the way through.
  for (const at of [0, 0.5, 1]) {
    const still = await held(page, "short", at);
    expect(still.left).toBe(0);
    expect(still.right).toBeLessThan(-40);
  }
});

test("with motion reduced the long line stays still, cut short, and its tooltip holds all of it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/surfaces/");
  const pane = line(page, "long");
  await expect(pane).toHaveAttribute("title", long);
  await expect(pane).toHaveCSS("text-overflow", "ellipsis");
  await expect(pane).toHaveCSS("overflow", "hidden");
  expect(await held(page, "long", 0)).toMatchObject({ left: 0, travels: false, faded: false });
});

test("with colours forced the long line travels without its fade", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/surfaces/");
  await line(page, "long").waitFor();
  expect(await held(page, "long", 0)).toMatchObject({ left: 0, travels: true, faded: false });
  expect((await held(page, "long", 1)).right).toBe(0);
});
