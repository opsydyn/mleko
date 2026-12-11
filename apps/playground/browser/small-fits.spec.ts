import { expect, test, type Page } from "@playwright/test";

// Four places where one thing ran into the next, each measured where it happened.

const toRack = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  await expect(page.locator("[data-normal-from]").first()).toBeVisible({ timeout: 20_000 });
};

const toDesk = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  const demo = page.locator("#demo");
  await demo.click();
  await expect(demo).toHaveAttribute("data-demo", "running", { timeout: 20_000 });
};

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [390, 844],
  [360, 640],
] as const) {
  test(`on a Rack ${width} wide no socket's default mark runs into the next`, async ({ page }) => {
    await toRack(page, width, height);
    // The rack fits itself to the window, and its marks move as it does.
    const marks = () =>
      page.locator("[data-normal-from]").evaluateAll((all) =>
        all.map((mark) => {
          const { left, right, top, bottom } = mark.getBoundingClientRect();
          return {
            from: mark.getAttribute("data-normal-from"),
            panel: mark.closest("[role=group]")?.getAttribute("aria-label"),
            left,
            right,
            top,
            bottom,
          };
        }),
      );
    const gaps = async () => {
      const all = await marks();
      return all.flatMap((one) =>
        all
          .filter(
            (other) =>
              other.panel === one.panel &&
              other.left > one.left &&
              other.top < one.bottom &&
              other.bottom > one.top,
          )
          .map((other) => Math.round(other.left - one.right)),
      );
    };
    await expect.poll(async () => (await gaps()).length).toBeGreaterThan(0);
    await expect.poll(async () => Math.min(...(await gaps()))).toBeGreaterThanOrEqual(5);
    // The Mix's two stand over sockets side by side, and are stacked: the code, then its
    // arrow, then the socket.
    const stacked = page.locator('[data-normal-mark="Stacked"]');
    await expect(stacked).toHaveCount(2);
    const order = await stacked.first().evaluate((mark) => {
      const [arrow, code] = [...mark.children].map((part) => part.getBoundingClientRect());
      return {
        codeOver: code!.bottom <= arrow!.top + 0.5,
        clear: mark.getBoundingClientRect().top,
      };
    });
    expect(order.codeOver).toBe(true);
    // And clear of the legend printed over them.
    const legend = await page
      .getByRole("group", { name: "Mix", exact: true })
      .getByText("Depth", { exact: true })
      .evaluate((depth) => depth.getBoundingClientRect().bottom);
    expect(order.clear - legend).toBeGreaterThanOrEqual(2);
  });
}

test("a Rack's status line says it is ready, not nothing, as it opens", async ({ page }) => {
  await toRack(page, 1440, 900);
  await expect(page.locator("[data-rack-status] [role=status]")).toHaveText("Ready");
});

for (const [width, height] of [
  [360, 640],
  [320, 568],
] as const) {
  test(`on a DJ desk ${width} wide no control of the mixer lies over another`, async ({ page }) => {
    await toDesk(page, width, height);
    const hits = await page.locator(".dj-mixer [role=slider]").evaluateAll((controls) => {
      const boxes = controls.map((control) => ({
        name: control.getAttribute("aria-label")!,
        box: control.getBoundingClientRect(),
      }));
      return boxes.flatMap((one, at) =>
        boxes
          .slice(at + 1)
          .filter(
            (other) =>
              Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left) >
                0.5 &&
              Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top) >
                0.5,
          )
          .map((other) => `${one.name} over ${other.name}`),
      );
    });
    expect(hits).toEqual([]);
    // The filter's switch, with its three names, is the widest thing among the dials.
    const [filter, fader] = await Promise.all(
      ["Filter knob effect", "Deck B level"].map((name) =>
        page
          .locator(".dj-mixer")
          .getByRole("slider", { name, exact: true })
          .evaluate((control) => {
            const { left, right } = control.getBoundingClientRect();
            return { left, right };
          }),
      ),
    );
    expect(fader!.left - filter!.right).toBeGreaterThanOrEqual(4);
  });
}

for (const [width, height] of [
  [900, 900],
  [1024, 1024],
  [1024, 768],
] as const) {
  test(`a square DJ desk ${width}×${height} gives its preset port the line its legend took`, async ({
    page,
  }) => {
    await toDesk(page, width, height);
    const card = page.locator('.dj-summary[data-side="A"]');
    await expect(page.locator(".dj-desk")).toHaveAttribute("data-layout", "Square");
    await expect(card.locator(".dj-programs")).toHaveAttribute("data-keys", "skip");
    // The port names what it holds, so its legend is not printed as well.
    await expect(card.locator(".dj-preset > strong")).toBeHidden();
    // And the name is read whole.
    const name = await card.locator(".dj-cart").evaluate((cart) => {
      const line = [...cart.querySelectorAll("*")].find(
        (part) => part.children.length === 0 && part.textContent!.trim().length > 2,
      )!;
      return { text: line.textContent!.trim(), room: line.clientWidth, needs: line.scrollWidth };
    });
    expect(name.text).toBe("Afterglow.milk");
    expect(name.needs).toBeLessThanOrEqual(name.room + 1);
  });
}
