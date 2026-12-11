import { expect, test } from "@playwright/test";

// The page can be installed and opens as an app of its own, full screen. It runs to the
// screen's edges, and keeps what it shows clear of a notch, a rounded corner and the home
// bar by its own margins.

test("the page names a manifest that asks for the full screen, with icons that are what they say", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const head = await page.evaluate(() => ({
    viewport: document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!.content,
    theme: document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content,
    manifest: document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href,
    touchIcon: document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')!.href,
    capable: ["mobile-web-app-capable", "apple-mobile-web-app-capable"].map(
      (name) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content,
    ),
    ground: getComputedStyle(document.documentElement).backgroundColor,
  }));
  expect(head.viewport).toContain("viewport-fit=cover");
  expect(head.capable).toEqual(["yes", "yes"]);
  // The browser's bars are the colour of the page's own ground.
  expect(head.theme).toBe("#151719");
  expect(head.ground).toBe("rgb(21, 23, 25)");

  const answer = await request.get(head.manifest);
  expect(answer.ok()).toBe(true);
  const manifest = (await answer.json()) as {
    name: string;
    display: string;
    display_override: Array<string>;
    start_url: string;
    scope: string;
    theme_color: string;
    background_color: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
  };
  expect(manifest).toMatchObject({
    name: "Mleko",
    display: "fullscreen",
    start_url: "/",
    scope: "/",
    theme_color: head.theme,
    background_color: head.theme,
  });
  // Where a device will not give the whole screen, the next best is a window of its own.
  expect(manifest.display_override.slice(0, 2)).toEqual(["fullscreen", "standalone"]);

  // Every icon is there, and is the size and kind it is listed as.
  const sized = async (address: string) =>
    page.evaluate(async (src) => {
      const picture = new Image();
      picture.src = src;
      await picture.decode();
      return `${picture.naturalWidth}x${picture.naturalHeight}`;
    }, address);
  const bitmaps = manifest.icons.filter((icon) => icon.type === "image/png");
  for (const icon of bitmaps) {
    const file = await request.get(icon.src);
    expect(file.ok()).toBe(true);
    expect(file.headers()["content-type"]).toContain("image/png");
    expect(await sized(icon.src)).toBe(icon.sizes);
  }
  // What an installer asks for: a 192 and a 512, and one it may cut to its own shape.
  expect(bitmaps.filter((icon) => icon.purpose === "any").map((icon) => icon.sizes)).toEqual([
    "192x192",
    "512x512",
  ]);
  expect(bitmaps.filter((icon) => icon.purpose === "maskable")).toHaveLength(1);
  expect(manifest.icons.some((icon) => icon.type === "image/svg+xml")).toBe(true);
  expect(await sized(head.touchIcon)).toBe("180x180");
});

// A phone with a notch, upright and on its side: the screen's safe area, as it reports it.
for (const [name, width, height, insets] of [
  ["upright", 390, 844, { top: 47, right: 0, bottom: 34, left: 0 }],
  ["on its side", 844, 390, { top: 0, right: 47, bottom: 21, left: 47 }],
] as const)
  test(`on a notched phone ${name} every view keeps inside the screen's safe area`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await page.goto("/");
    const demo = page.locator("#demo");
    await demo.click();
    await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
    for (const view of ["DJ", "Player", "Rack"]) {
      await page.getByRole("button", { name: view, exact: true }).click();
      await expect(page.locator("main")).toHaveAttribute("data-view", view);
      if (view === "DJ")
        await expect
          .poll(() =>
            page
              .locator(".dj-desk")
              .evaluate((desk) => getComputedStyle(desk).getPropertyValue("--u")),
          )
          .toMatch(/px$/);
      const look = () =>
        page.evaluate((safe) => {
          const main = document.querySelector("main")!;
          const style = getComputedStyle(main);
          const sides = {
            left: safe.left,
            right: innerWidth - safe.right,
            top: safe.top,
          };
          // The page scrolls down in some views, so its foot is judged only where it does not.
          const fixed = document.documentElement.scrollHeight <= innerHeight;
          const outside = [
            ...main.querySelectorAll("button, [role=slider], [role=meter], canvas, h1, output"),
          ]
            .filter((element) => {
              const box = element.getBoundingClientRect();
              if (box.width === 0 || getComputedStyle(element).visibility === "hidden")
                return false;
              return (
                box.left < sides.left - 0.5 ||
                box.right > sides.right + 0.5 ||
                box.top + scrollY < sides.top - 0.5 ||
                (fixed && box.bottom > innerHeight - safe.bottom + 0.5)
              );
            })
            .map((element) => element.getAttribute("aria-label") ?? element.tagName);
          return {
            margins: [
              style.paddingTop,
              style.paddingRight,
              style.paddingBottom,
              style.paddingLeft,
            ].map(parseFloat),
            outside,
            sideways: document.documentElement.scrollWidth - innerWidth,
          };
        }, insets);
      // A view fits itself to its room a frame or two after it is shown.
      await expect.poll(async () => (await look()).outside).toEqual([]);
      const drawn = await look();
      // Each margin is the screen's safe area or the page's own, whichever is more.
      expect(drawn.margins[0]).toBeGreaterThanOrEqual(insets.top);
      expect(drawn.margins[1]).toBeGreaterThanOrEqual(insets.right);
      expect(drawn.margins[2]).toBeGreaterThanOrEqual(insets.bottom);
      expect(drawn.margins[3]).toBeGreaterThanOrEqual(insets.left);
      expect(Math.min(...drawn.margins)).toBeGreaterThanOrEqual(8);
      expect(drawn.outside).toEqual([]);
      expect(drawn.sideways).toBeLessThanOrEqual(0);
    }
  });

test("with no notch the page keeps the margins it had", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  // 3vw of 1440 is over the Player's most: 36px all round.
  await expect(page.locator("main")).toHaveCSS("padding", "36px");
  await page.locator("#demo").click();
  await expect(page.locator("main")).toHaveAttribute("data-view", "DJ");
  // 1.2vw of 1440.
  await expect(page.locator("main")).toHaveCSS("padding", "17.28px");
});
