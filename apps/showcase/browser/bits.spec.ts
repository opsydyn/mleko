import { expect, test } from "@playwright/test";

// The Bits story, in Chrome: every screw head is drawn, quiet, and readable with colours forced.
test("draws every screw head, hidden and untouchable", async ({ page }) => {
  await page.goto("/bits/");
  for (const kind of ["Cross", "Slot", "Hex"]) {
    const screws = page.locator(`[data-bits="screws"] [data-screw="${kind}"]`);
    await expect(screws).toHaveCount(3);
    await expect(screws.first()).toHaveAttribute("aria-hidden", "true");
    await expect(screws.first()).toHaveCSS("pointer-events", "none");
  }
});

test("rings each head and draws its recess in the text colour when colours are forced", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/bits/");
  const text = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "CanvasText";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  for (const kind of ["Cross", "Slot", "Hex"]) {
    const drawn = await page
      .locator(`[data-bits="screws"] [data-screw="${kind}"]`)
      .first()
      .evaluate((el) => ({
        border: getComputedStyle(el).borderTopColor,
        recess:
          getComputedStyle(el, "::after").backgroundImage +
          getComputedStyle(el, "::after").backgroundColor,
      }));
    expect(drawn.border).toBe(text);
    expect(drawn.recess).toContain(text);
  }
});

test("draws every lamp kind in every colour, dark to lit, and fills the lit ones when colours are forced", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/bits/");
  for (const kind of ["Round", "Segment", "Jewel"]) {
    const lamps = page.locator(`[data-bits="lamps"] [data-lamp="${kind}"]`);
    await expect(lamps).toHaveCount(16);
    const fills = await lamps.evaluateAll((all) =>
      all.map((el) => [el.hasAttribute("data-lit"), getComputedStyle(el).backgroundColor]),
    );
    const dark = fills.filter(([lit]) => !lit).map(([, fill]) => fill);
    const lit = fills.filter(([lit]) => lit).map(([, fill]) => fill);
    // A dark lamp is the ground and a lit one the text colour, never the same.
    expect(new Set(dark).size).toBe(1);
    expect(new Set(lit).size).toBe(1);
    expect(dark[0]).not.toBe(lit[0]);
    // No glow is left on a lit lamp: the browser would drop it, and a kept one is coloured.
    const glows = await lamps.evaluateAll((all) => all.map((el) => getComputedStyle(el).boxShadow));
    expect(new Set(glows)).toEqual(new Set(["none"]));
  }
});

test("draws a plug for every cable colour, and a ring round its cable when colours are forced", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/bits/");
  const plugs = page.locator('[data-bits="plugs"] [data-plug]');
  await expect(plugs).toHaveCount(10);
  const looks = await plugs.evaluateAll((all) =>
    all.map((el) => [getComputedStyle(el).backgroundImage, getComputedStyle(el).borderTopStyle]),
  );
  // Every colour of cable looks the same with colours forced: one ring, one centre.
  expect(new Set(looks.map(([image]) => image)).size).toBe(1);
  expect(new Set(looks.map(([, border]) => border))).toEqual(new Set(["solid"]));
});

test("draws the rack's parts, and keeps the grip's dots when colours are forced", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/bits/");
  const parts = page.locator('[data-bits="rack"]');
  await expect(parts.locator("[data-rail]")).toHaveCount(2);
  await expect(parts.locator("[data-blank]")).toHaveCount(3);
  const dots = await parts
    .locator("[data-grip]")
    .evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(dots).toContain("radial-gradient");
});

test("draws the panel's parts, the socket still a socket when colours are forced", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/bits/");
  const parts = page.locator('[data-bits="panel"]');
  await expect(parts.locator("[data-socket]")).toHaveCount(3);
  await expect(parts.locator("[data-scribe]")).toHaveCount(4);
  await expect(parts.locator("[data-bezel]")).toHaveCount(3);
  // A television's cabinet is a plain bezel in forced colours: a rule, no cabinet.
  const set = parts.locator('[data-bezel="Cathode"]');
  await expect(set).toHaveCSS("border-top-style", "solid");
  await expect(set).toHaveCSS("background-image", "none");
  const washer = parts.locator("[data-socket] > span").first();
  await expect(washer).toHaveCSS("border-top-style", "solid");
});

test("draws the Rack view's parts, and says a screen has no picture", async ({ page }) => {
  await page.goto("/bits/");
  const parts = page.locator('[data-bits="view"]');
  await expect(parts.getByRole("img", { name: "Monitor 2: no picture" })).toBeVisible();
  await expect(parts.locator("[data-normal]")).toHaveCount(4);
  await expect(parts.locator('[data-drop-well="Hidden"]')).toBeHidden();
  await expect(parts.locator('[data-drop-well="Over"]')).toHaveText("Load preset");
  await expect(parts.locator("[data-cheek]")).toHaveCount(2);
  // A bay: a rail above and below a plate screwed in at its corners, holding a screen.
  const bay = parts.locator("[data-bay]");
  await expect(bay).toHaveCount(1);
  await expect(bay.locator("> [data-rail]")).toHaveCount(2);
  const plate = bay.getByRole("group", { name: "Main screen" });
  await expect(plate.locator("[data-screw]")).toHaveCount(4);
  await expect(plate.getByRole("img", { name: "Main: no picture" })).toBeVisible();
});

test("keeps the drop well's dashes still when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/bits/");
  await expect(page.locator('[data-bits="view"] [data-drop-well="Over"]')).toHaveCSS(
    "animation-name",
    "none",
  );
});
