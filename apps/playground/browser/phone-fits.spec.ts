import { expect, test, type Page } from "@playwright/test";

// A second pass over the smallest screens and the user's forced colours: what was cut
// short, too small for a finger, lying over its neighbour or not drawn at all.

const toDesk = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
};

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [320, 568],
] as const) {
  test(`on a DJ desk ${width} wide every key's legend is inside its key, and nothing lies on the beat count`, async ({
    page,
  }) => {
    await toDesk(page, width, height);
    const seen = await page.locator(".dj-desk").evaluate((desk) => {
      // How far inside its key a legend's lettering ends, at the nearer side.
      const legends = [...desk.querySelectorAll("button")].flatMap((key) => {
        const box = key.getBoundingClientRect();
        return [...key.querySelectorAll("*")]
          .filter((part) => part.children.length === 0 && part.textContent!.trim().length > 1)
          .map((part) => {
            const range = document.createRange();
            range.selectNodeContents(part);
            const text = range.getBoundingClientRect();
            return {
              legend: part.textContent!.trim(),
              spare: Math.min(text.left - box.left, box.right - text.right),
            };
          })
          .filter(() => box.width > 0);
      });
      const side = desk.querySelector('.dj-transport[data-side="A"]')!;
      const box = (selector: string) => side.querySelector(selector)!.getBoundingClientRect();
      const count = box(".dj-count");
      const rounds = [...side.querySelectorAll(".dj-round")].map((round) =>
        round.getBoundingClientRect(),
      );
      const jog = box(".dj-jog");
      // The wheel is round: how far the count's nearest corner is from its rim.
      const [cx, cy, radius] = [jog.left + jog.width / 2, jog.top + jog.height / 2, jog.width / 2];
      const corner = Math.hypot(Math.max(0, cx - count.right), Math.max(0, cy - count.bottom));
      return {
        legends,
        roundsUnderCount: Math.min(...rounds.map((round) => round.top)) - count.bottom,
        countFromRim: corner - radius,
      };
    });
    expect(seen.legends.length).toBeGreaterThan(6);
    // A cap's edge is 2px inside its key.
    expect(seen.legends.filter((each) => each.spare < 3)).toEqual([]);
    // Cue stands under the beat count's names, and the names stop short of the wheel.
    expect(seen.roundsUnderCount).toBeGreaterThanOrEqual(2);
    expect(seen.countFromRim).toBeGreaterThanOrEqual(0);
  });
}

for (const [width, height] of [
  [844, 390],
  [667, 375],
] as const) {
  test(`a Player on a ${width}×${height} phone on its side has its transport beside the scrubber`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".player-keys")).toBeVisible();
    const seen = await page.evaluate(() => {
      const box = (element: Element) => element.getBoundingClientRect();
      const scrubber = box(
        document.querySelector('[role="slider"][aria-label^="Track position"]')!,
      );
      return {
        scrubber: { top: scrubber.top, bottom: scrubber.bottom, right: scrubber.right },
        picture: box(document.querySelector("main > canvas")!).height,
        keys: [...document.querySelectorAll(".player-key button")].map((key) => {
          const { left, top, bottom, right } = box(key);
          return { left, top, bottom, right };
        }),
        window: { width: innerWidth, height: innerHeight },
      };
    });
    expect(seen.keys).toHaveLength(4);
    for (const key of seen.keys) {
      // On the first screen, at the end of the scrubber's own line.
      expect(key.bottom).toBeLessThanOrEqual(seen.window.height - 8);
      expect(key.right).toBeLessThanOrEqual(seen.window.width);
      expect(key.left).toBeGreaterThanOrEqual(seen.scrubber.right);
      const middle = (key.top + key.bottom) / 2;
      expect(middle).toBeGreaterThan(seen.scrubber.top);
      expect(middle).toBeLessThan(seen.scrubber.bottom);
    }
    // The picture keeps most of the screen above them.
    expect(seen.picture).toBeGreaterThan(seen.window.height * 0.4);
    // And the keyboard goes from the scrubber to the keys beside it.
    await page.getByRole("slider", { name: /^Track position/ }).focus();
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => document.activeElement?.closest(".player-keys") !== null),
    ).toBe(true);
  });
}

test("a Player's ten program keys stand in two rows of five where one row's would be too small", async ({
  page,
}) => {
  const keys = () =>
    page
      .getByRole("group", { name: "Programs keys" })
      .getByRole("button")
      .evaluateAll((all) =>
        all.map((key) => {
          const { top, width, height } = key.getBoundingClientRect();
          return { top: Math.round(top), width, height };
        }),
      );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const narrow = await keys();
  expect(narrow).toHaveLength(10);
  expect(new Set(narrow.map((key) => key.top)).size).toBe(2);
  for (const key of narrow) {
    expect(key.width).toBeGreaterThanOrEqual(24);
    expect(key.height).toBeGreaterThanOrEqual(24);
  }
  // With the width for ten that a finger can press, they keep their one row.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => new Set((await keys()).map((key) => key.top)).size).toBe(1);
  for (const key of await keys()) expect(key.width).toBeGreaterThanOrEqual(24);
});

test("a square DJ desk 768 wide names its preset whole beside its skip keys", async ({ page }) => {
  await toDesk(page, 768, 768);
  const card = page.locator('.dj-summary[data-side="A"]');
  await expect(card.locator(".dj-programs")).toHaveAttribute("data-keys", "skip");
  const seen = await card.evaluate((summary) => {
    const line = [...summary.querySelector(".dj-cart")!.querySelectorAll("*")].find(
      (part) => part.children.length === 0 && part.textContent!.trim().length > 2,
    )!;
    return {
      text: line.textContent!.trim(),
      room: line.clientWidth,
      needs: line.scrollWidth,
      keys: [...summary.querySelectorAll("[data-program-skip] button")].map(
        (key) => key.getBoundingClientRect().width,
      ),
    };
  });
  expect(seen.text).toBe("Afterglow.milk");
  expect(seen.needs).toBeLessThanOrEqual(seen.room + 1);
  // The keys gave up a little for it, and are still a finger's width.
  expect(seen.keys).toHaveLength(2);
  for (const key of seen.keys) expect(key).toBeGreaterThanOrEqual(24);
});

test("on a phone a Milk's display says its program's number and its name, which travels", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  const display = page
    .getByRole("group", { name: "Milk A", exact: true })
    .locator("[data-program-figure]");
  await expect(display.locator("[data-program-number]")).toHaveText("00");
  const name = display.locator("[data-ticker]");
  await expect(name).toHaveText("Afterglow");
  // The module is a few letters wide: the name is longer than its line, and is moving.
  const line = await name.evaluate((pane) => {
    const moving = pane.querySelector("span")!;
    return {
      longer: moving.getBoundingClientRect().width - pane.clientWidth,
      travelling: moving.getAnimations().length,
    };
  });
  expect(line.longer).toBeGreaterThan(4);
  expect(line.travelling).toBe(1);
  // Next brings the next program's number and name to it.
  await page
    .getByRole("group", { name: "Milk A", exact: true })
    .getByRole("button", { name: /^Next program/ })
    .click();
  await expect(display.locator("[data-program-number]")).toHaveText("01");
  await expect(name).toHaveText("Mleko");
});

test("with colours forced the Player's line-in jack is drawn, and the chosen view's key is told", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const jack = page.getByRole("switch", { name: /^Line in/ });
  await expect(jack).toBeVisible();
  // Its collar, its plug's barrel and boot, and its lamp, each a line.
  const lines = await jack.evaluate(
    (socket) =>
      [...socket.querySelectorAll("*")].filter((part) => {
        const style = getComputedStyle(part);
        return style.borderTopStyle === "solid" && parseFloat(style.borderTopWidth) >= 0.9;
      }).length,
  );
  expect(lines).toBeGreaterThanOrEqual(4);
  // The view in use is the only key on the highlight.
  const grounds = await page.locator("#view-controls button").evaluateAll((keys) =>
    keys.map((key) => ({
      pressed: key.getAttribute("aria-pressed"),
      ground: getComputedStyle(key).backgroundColor,
    })),
  );
  const chosen = grounds.filter((key) => key.pressed === "true");
  expect(chosen).toHaveLength(1);
  expect(grounds.filter((key) => key.ground === chosen[0]!.ground)).toHaveLength(1);
});
