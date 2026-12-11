import { expect, test, type Locator, type Page } from "@playwright/test";

// A title too long for its line travels across it, and where it runs on past an edge of
// the line it fades out there. This is what only a browser can say: how much of the
// lettering shows at each edge, as the line rests at its start, travels, and rests at its
// end. Each is measured against the same line with the fade taken off.

// How much of the line's ink shows in its left, middle and right eighth, from 0 to 1.
const showing = async (page: Page, pane: Locator, at: number) => {
  const hold = (fade: string) =>
    pane.evaluate(
      (element, [time, mask]) => {
        const line = element.querySelector<HTMLElement>("span")!;
        const [travel] = line.getAnimations();
        travel!.pause();
        travel!.currentTime = time! * 11_000;
        line.style.maskImage = mask!;
      },
      [at, fade] as const,
    );
  await hold("");
  const faded = (await pane.screenshot()).toString("base64");
  await hold("none");
  const whole = (await pane.screenshot()).toString("base64");
  await hold("");
  return page.evaluate(
    async ([first, second]) => {
      const ink = async (encoded: string) => {
        const bytes = Uint8Array.from(atob(encoded), (each) => each.charCodeAt(0));
        const picture = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const canvas = new OffscreenCanvas(picture.width, picture.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(picture, 0, 0);
        const { data, width, height } = context.getImageData(0, 0, picture.width, picture.height);
        // The lettering is light on a dark ground: a column's ink is its light over the
        // darkest pixel of the picture.
        const light = (at: number) => data[at]! + data[at + 1]! + data[at + 2]!;
        let ground = Infinity;
        for (let at = 0; at < data.length; at += 4) ground = Math.min(ground, light(at));
        const columns = Array.from({ length: width }, (_, x) => {
          let sum = 0;
          for (let y = 0; y < height; y++) sum += light((y * width + x) * 4) - ground;
          return sum;
        });
        const part = (from: number, to: number) =>
          columns
            .slice(Math.floor(from * width), Math.ceil(to * width))
            .reduce((sum, each) => sum + each, 0);
        return [part(0, 0.125), part(0.4, 0.6), part(0.875, 1)];
      };
      const [faded, whole] = [await ink(first!), await ink(second!)];
      // A part with no lettering in it hides none.
      const share = (index: number) =>
        whole[index]! < 1000 ? 1 : Math.round((faded[index]! / whole[index]!) * 100) / 100;
      return { left: share(0), middle: share(1), right: share(2) };
    },
    [faded, whole] as const,
  );
};

const startDemo = async (page: Page) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
  return page.locator('.dj-summary[data-side="A"]');
};

test("a title that travels fades at the edge it runs on past, and is whole where it rests", async ({
  page,
}) => {
  const deck = await startDemo(page);
  const pane = deck.locator(".dj-track-name [data-ticker]");
  // The demo's title is longer than its line on a laptop's desk.
  const wider = await pane.evaluate(
    (element) => element.querySelector("span")!.getBoundingClientRect().width - element.clientWidth,
  );
  expect(wider).toBeGreaterThan(20);

  // Resting at its start: whole on the left, fading out on the right.
  const start = await showing(page, pane, 0);
  expect(start.left).toBeGreaterThan(0.97);
  expect(start.middle).toBeGreaterThan(0.97);
  expect(start.right).toBeLessThan(0.5);
  // Half way: some of it is hidden past each edge, and each edge is soft.
  const half = await showing(page, pane, 0.5);
  expect(half.left).toBeLessThan(0.9);
  expect(half.middle).toBeGreaterThan(0.97);
  expect(half.right).toBeLessThan(0.9);
  // Resting at its end: fading in on the left, whole on the right.
  const end = await showing(page, pane, 1);
  expect(end.left).toBeLessThan(0.5);
  expect(end.middle).toBeGreaterThan(0.97);
  expect(end.right).toBeGreaterThan(0.97);
});

test("a title only a little too long fades over that little, and no more", async ({ page }) => {
  const deck = await startDemo(page);
  const pane = deck.locator(".dj-track-name [data-ticker]");
  // The demo's title, set in a size at which it is a few pixels too long for its line.
  const wider = await pane.evaluate((element) => {
    const line = element.querySelector("span")!;
    const size = parseFloat(getComputedStyle(element).fontSize);
    const fits = (element.clientWidth + 12) / line.getBoundingClientRect().width;
    element.style.fontSize = `${size * fits}px`;
    return line.getBoundingClientRect().width - element.clientWidth;
  });
  expect(wider).toBeGreaterThan(3);
  expect(wider).toBeLessThan(14);
  // A fade of the longest width would hide most of the line's last eighth, as it does of
  // a long title's. This one takes the edge off it.
  const start = await showing(page, pane, 0);
  expect(start.left).toBeGreaterThan(0.97);
  expect(start.middle).toBeGreaterThan(0.97);
  expect(start.right).toBeGreaterThan(0.8);
  expect(start.right).toBeLessThan(0.995);
  const end = await showing(page, pane, 1);
  expect(end.left).toBeGreaterThan(0.8);
  expect(end.left).toBeLessThan(0.995);
  expect(end.middle).toBeGreaterThan(0.97);
  expect(end.right).toBeGreaterThan(0.97);
});

test("a line that fits its pane fades nowhere", async ({ page }) => {
  const deck = await startDemo(page);
  const pane = deck.locator(".dj-filename [data-ticker]");
  const spare = await pane.evaluate(
    (element) => element.clientWidth - element.querySelector("span")!.getBoundingClientRect().width,
  );
  expect(spare).toBeGreaterThan(20);
  for (const at of [0, 0.5, 1])
    expect(await showing(page, pane, at)).toEqual({ left: 1, middle: 1, right: 1 });
});

test("with motion reduced a long title stays still, cut short, with no fade", async ({ page }) => {
  const deck = await startDemo(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const line = deck.locator(".dj-track-name [data-ticker] > span");
  await expect
    .poll(() =>
      line.evaluate((element) => ({
        moving: element.getAnimations().length,
        mask: getComputedStyle(element).maskImage,
      })),
    )
    .toEqual({ moving: 0, mask: "none" });
});
