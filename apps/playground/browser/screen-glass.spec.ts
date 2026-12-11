import { expect, test, type Page } from "@playwright/test";

// A screen is behind glass: a sheen in one corner, a shadow under the frame's edge, and a
// wash of light as it gets its picture. The picture is a canvas lifted into a layer of its
// own, so only a browser can say the glass lies over it and not behind it.
const startDemo = async (page: Page) => {
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
};

test("the desk's Program screen is behind glass that covers its picture and takes no touch", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await startDemo(page);
  const slot = page.locator("#dj-program-slot");
  await expect(slot.locator("canvas")).toBeVisible();
  const pane = page.locator(".dj-program > .dj-glass > [data-pane]");
  await expect(pane).toHaveAttribute("data-lit", "");
  const drawn = await pane.evaluate((element) => {
    const glass = element.getBoundingClientRect();
    const slot = document.querySelector("#dj-program-slot")!;
    const picture = slot.getBoundingClientRect();
    const canvas = slot.querySelector("canvas")!;
    const wrap = element.parentElement!;
    const style = getComputedStyle(element);
    return {
      off: [
        glass.left - picture.left,
        glass.top - picture.top,
        glass.width - picture.width,
        glass.height - picture.height,
      ].map(Math.round),
      // The same layer as the picture, and later in the page: so over it.
      layers: [getComputedStyle(canvas).zIndex, getComputedStyle(wrap).zIndex],
      after: Boolean(slot.compareDocumentPosition(wrap) & Node.DOCUMENT_POSITION_FOLLOWING),
      sheen: style.backgroundImage.includes("gradient"),
      edge: style.boxShadow.includes("inset"),
      touch: style.pointerEvents,
      strike: style.animationName,
    };
  });
  expect(drawn.off).toEqual([0, 0, 0, 0]);
  expect(drawn.layers).toEqual(["1", "1"]);
  expect(drawn).toMatchObject({ after: true, sheen: true, edge: true, touch: "none" });
  expect(drawn.strike).toContain("screen-strike");

  // In Disco the picture fills the room, and there is no glass over a room.
  await page.getByRole("button", { name: "Disco mode" }).click();
  await expect(page.locator(".dj-glass")).toHaveCount(0);
  await expect(slot.locator("canvas")).toBeVisible();
});

test("the glass does not strike with motion reduced, and is gone with colours forced", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await startDemo(page);
  const pane = page.locator(".dj-program > .dj-glass > [data-pane]");
  await expect(pane).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ forcedColors: "active" });
  await expect(pane).toBeHidden();
});

test("each Rack screen with a picture is behind lit glass, laid over the picture", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await startDemo(page);
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  const main = page.locator('[data-bezel]:has([data-screen="Main"])');
  await expect(main.locator("canvas")).toBeVisible();
  await expect(main).toHaveAttribute("data-lit", "");
  const drawn = await page.locator("[data-bezel]").evaluateAll((bezels) =>
    bezels.map((bezel) => {
      const glass = getComputedStyle(bezel, "::after");
      const canvas = bezel.querySelector("canvas");
      return {
        lit: bezel.hasAttribute("data-lit"),
        picture: canvas !== null && bezel.querySelector("[data-no-signal]") === null,
        // The bezel's glass is its last layer; the picture's layer is no higher.
        over: canvas === null || Number(glass.zIndex) >= Number(getComputedStyle(canvas).zIndex),
        touch: glass.pointerEvents,
        strikes: glass.animationName.includes("screen-strike"),
      };
    }),
  );
  expect(drawn).toHaveLength(3);
  for (const screen of drawn) {
    expect(screen.lit).toBe(screen.picture);
    expect(screen.strikes).toBe(screen.picture);
    expect(screen).toMatchObject({ over: true, touch: "none" });
  }
  expect(drawn.some((screen) => screen.lit)).toBe(true);
});
