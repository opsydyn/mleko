import { expect, test, type Page } from "@playwright/test";

// The Rack story, built, in Chrome. What only a browser can show: cables drawn from the
// ports' real places, dragged by a pointer, carried with a module, and coming to rest.

const watched = (page: Page) => {
  const errors: Array<string> = [];
  page.on("console", (message) => {
    // The showcase has no favicon, and Chrome asks for one on every page.
    if (message.type() === "error" && !message.location().url.endsWith("/favicon.ico"))
      errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
};

const open = async (page: Page) => {
  // vite preview serves a folder's page only with its trailing slash.
  await page.goto("/rack/");
  await expect(page.locator("[data-rack-module]")).toHaveCount(6);
  await expect(page.locator('[data-part="cables"] [data-cable]')).toHaveCount(5);
  // A late font moves the ports, and the cables with them: let the page settle first.
  await page.evaluate(() => document.fonts.ready);
};

const status = (page: Page) => page.locator("[data-voice-status] [role=status]");
// The patch list's cables, not the defaults listed after them.
// The patch sheet's rows, not the module list's.
const sheet = (page: Page) => page.getByRole("region", { name: "Patch", exact: true });
const cables = (page: Page) => sheet(page).locator("li:not([data-default])");
const cable = (page: Page, said: string) => sheet(page).locator("li", { hasText: said });
const port = (page: Page, label: string) =>
  page.getByRole("button", { name: new RegExp(`^${label}(,|$)`) });
const preset = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const order = (page: Page) =>
  page
    .locator("[data-rack-row]")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll<HTMLElement>("[data-rack-module]")].map(
          (cell) => cell.dataset.rackModule,
        ),
      ),
    );

const centreOf = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

// Moves the mouse in small steps, as a hand does, so every listener on the way sees it.
const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 12, from.y + 12, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 16 });
  await page.mouse.up();
};

/**
 * How far, at worst, the drawn cables are from their ports: each path's ends against its
 * ports' centres, and the rope's own ends against the points straight below them, where
 * the rope is pinned.
 */
const drift = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector('[data-part="cables"]')!;
    const box = svg.getBoundingClientRect();
    const centre = (id: string) => {
      const at = document.querySelector(`[data-port="${id}"]`)!.getBoundingClientRect();
      return { x: at.left + at.width / 2 - box.left, y: at.top + at.height / 2 - box.top };
    };
    const off = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot(a.x - b.x, a.y - b.y);
    return Math.max(
      0,
      ...[...svg.querySelectorAll<SVGGElement>("[data-cable]")]
        .filter((group) => group.dataset.cable !== "held")
        .flatMap((group) => {
          const [from, to] = group.dataset.cable!.split(">") as [string, string];
          const d = group.querySelector('[data-part="body"]')!.getAttribute("d")!;
          const n = [...d.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));
          const point = (i: number) => ({ x: n.at(i)!, y: n.at(i + 1)! });
          const [start, lead, back, finish] = [point(0), point(2), point(-4), point(-2)];
          const a = centre(from);
          const b = centre(to);
          // The rope leaves each plug straight down, a little below the port's centre.
          const hangs = (rope: { x: number; y: number }, at: { x: number; y: number }) =>
            Math.max(Math.abs(rope.x - at.x), Number(rope.y <= at.y || rope.y - at.y > 30) * 99);
          return [off(start, a), off(finish, b), hangs(lead, a), hangs(back, b)];
        }),
    );
  });

test("patches by keyboard: Enter takes a cable and puts it in, Escape and Delete undo", async ({
  page,
}) => {
  const errors = watched(page);
  await open(page);
  await preset(page, "Empty").click();
  await expect(cables(page)).toHaveCount(0);

  await port(page, "Oscillator saw out").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(/^Holding a cable from Oscillator saw out/);
  // An output goes only to an input: a second output takes the cable instead.
  await port(page, "Oscillator square out").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Holding a cable from Oscillator square out instead.");
  await expect(cables(page)).toHaveCount(0);
  await port(page, "Filter in").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Oscillator square out to Filter in.");
  await expect(cable(page, "Oscillator square out to Filter in")).toHaveCount(1);
  await expect(port(page, "Filter in")).toHaveAccessibleName(
    "Filter in, joined to Oscillator square out",
  );

  await port(page, "LFO out").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(status(page)).toHaveText("Put the cable down.");
  await expect(cables(page)).toHaveCount(1);

  await port(page, "Filter in").focus();
  await page.keyboard.press("Delete");
  await expect(status(page)).toHaveText("Unpatched Oscillator square out from Filter in.");
  await expect(cables(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("patches by pointer: a drag from an output to an input, and the plug pulled out", async ({
  page,
}) => {
  const errors = watched(page);
  await open(page);
  await preset(page, "Empty").click();
  await expect(cables(page)).toHaveCount(0);

  // Font metrics can push the lower row below the viewport. Scroll before
  // measuring either end so both coordinates belong to the same viewport.
  await page
    .locator('[data-rack-row="0"]')
    .evaluate((row) => row.scrollIntoView({ block: "start", behavior: "instant" }));
  const jack = async (id: string) => {
    const selector = `[data-port="${id}"]`;
    const point = await centreOf(page, selector);
    // Fractional edges can be clipped. The actual drag point must hit the port.
    expect(
      await page
        .locator(selector)
        .evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), point),
      id,
    ).toBe(true);
    return point;
  };
  await drag(page, await jack("lfo-out"), await jack("vcf-cv"));
  await expect(cable(page, "LFO out to Filter cutoff in")).toHaveCount(1);
  await expect(page.locator('[data-cable="lfo-out>vcf-cv"]')).toHaveCount(1);
  await expect.poll(() => drift(page)).toBeLessThan(2);

  // Pulled out of the input and let go over a blank panel, the cable is put down.
  const blank = (await page.locator("[data-rack-blank]").first().boundingBox())!;
  await drag(page, await centreOf(page, '[data-port="vcf-cv"]'), {
    x: blank.x + blank.width / 2,
    y: blank.y + blank.height / 2,
  });
  await expect(cables(page)).toHaveCount(0);
  await expect(page.locator('[data-part="cables"] [data-cable]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("carries a module by its title strip, its cables with it, and back by keyboard", async ({
  page,
}) => {
  const errors = watched(page);
  await open(page);
  await preset(page, "Wobble").click();
  await expect(cable(page, "LFO out to Filter cutoff in")).toHaveCount(1);
  expect(await order(page)).toEqual([
    ["osc", "vcf", "env"],
    ["lfo", "seq", "mix"],
  ]);

  // Up into the top row's free units, past the envelope.
  const blank = (await page.locator('[data-rack-row="0"] [data-rack-blank]').boundingBox())!;
  await drag(page, await centreOf(page, '[data-rack-module="lfo"] [data-rack-grip]'), {
    x: blank.x + blank.width / 2,
    y: blank.y + 40,
  });
  await expect
    .poll(() => order(page))
    .toEqual([
      ["osc", "vcf", "env", "lfo"],
      ["seq", "mix"],
    ]);
  await expect.poll(() => drift(page)).toBeLessThan(2);

  // A knob turned by pointer turns; the module it is on stays where it is.
  const rate = page.getByRole("slider", { name: "LFO rate" });
  const before = await rate.getAttribute("aria-valuenow");
  const knob = await centreOf(page, '[data-rack-module="lfo"] [role="slider"]');
  await drag(page, knob, { x: knob.x, y: knob.y - 60 });
  await expect(rate).not.toHaveAttribute("aria-valuenow", before!);
  expect(await order(page)).toEqual([
    ["osc", "vcf", "env", "lfo"],
    ["seq", "mix"],
  ]);

  // Escape puts a lifted module back where it was.
  const move = page.getByRole("button", { name: "Move LFO", exact: true });
  await move.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await expect
    .poll(() => order(page))
    .toEqual([
      ["osc", "vcf", "env", "lfo"],
      ["seq", "mix"],
    ]);

  // Down a row and dropped, by keyboard, with the cables following.
  await move.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await order(page))[1]).toContain("lfo");
  await expect(move).toBeFocused();
  await expect.poll(() => drift(page)).toBeLessThan(2);
  expect(errors).toEqual([]);
});

test("never lets a row take more modules than it has units for", async ({ page }) => {
  const errors = watched(page);
  await open(page);
  const top = ["osc", "vcf", "env"];
  // The sequencer is 20 units; the top row has 8 to spare.
  await page.getByRole("button", { name: "Move Sequencer", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("[data-rack] [role=status]")).toHaveText(
    "Row 1 has 8 units free. Sequencer needs 20.",
  );
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await order(page))[0]).toEqual(top);
  // Dragged there, it is refused too, and stays in its own row.
  const seq = await centreOf(page, '[data-rack-module="seq"] [data-rack-grip]');
  const blank = (await page.locator('[data-rack-row="0"] [data-rack-blank]').boundingBox())!;
  await drag(page, seq, { x: blank.x + blank.width / 2, y: blank.y + 60 });
  await expect.poll(async () => (await order(page))[0]).toEqual(top);
  expect((await order(page))[1]).toContain("seq");
  expect(errors).toEqual([]);
});

test("keeps every cable on its ports when the page is resized", async ({ page }) => {
  const errors = watched(page);
  await open(page);
  await expect.poll(() => drift(page)).toBeLessThan(2);
  for (const width of [1000, 1600]) {
    const before = await centreOf(page, '[data-port="vcf-out"]');
    await page.setViewportSize({ width, height: 1100 });
    // Judged only once the new size is laid out and the ports have moved.
    await expect.poll(() => centreOf(page, '[data-port="vcf-out"]')).not.toEqual(before);
    await expect.poll(() => drift(page)).toBeLessThan(2);
  }
  expect(errors).toEqual([]);
});

// The cables as drawn: each one's path, by its ports.
const drawn = (page: Page) =>
  page
    .locator('[data-part="cables"] [data-cable] [data-part="body"]')
    .evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));

test("the cables swing when a module moves under them, then come to rest", async ({ page }) => {
  const errors = watched(page);
  await open(page);
  await preset(page, "Wobble").click();
  await expect(cable(page, "LFO out to Filter cutoff in")).toHaveCount(1);
  // A cable is put in hanging at rest; it is moving its ports that sets it swinging.
  await page.getByRole("button", { name: "Move LFO", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await order(page))[0]).toContain("lfo");
  const first = await drawn(page);
  await page.waitForTimeout(100);
  expect(await drawn(page)).not.toEqual(first);
  // And then still: two looks a while apart see the same ropes, on their ports.
  await expect
    .poll(
      async () => {
        const now = await drawn(page);
        await page.waitForTimeout(400);
        return JSON.stringify(await drawn(page)) === JSON.stringify(now);
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  expect(await drift(page)).toBeLessThan(2);
  expect(errors).toEqual([]);
});

test("under reduced motion the cables hang still from the start, on their ports", async ({
  page,
}) => {
  const errors = watched(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await preset(page, "Wobble").click();
  // The list changes at once; the drawing on the next frame.
  await expect(page.locator('[data-part="cables"] [data-cable]')).toHaveCount(4);
  await expect(page.locator('[data-cable="lfo-out>vcf-cv"]')).toHaveCount(1);
  await expect.poll(() => drift(page)).toBeLessThan(2);
  const first = await drawn(page);
  await page.waitForTimeout(400);
  expect(await drawn(page)).toEqual(first);
  expect(errors).toEqual([]);
});

test("the page's own switch holds the cables still, whatever the system says", async ({ page }) => {
  const errors = watched(page);
  await open(page);
  await page.getByRole("button", { name: "Reduced motion" }).click();
  await preset(page, "Wobble").click();
  // The list changes at once; the drawing on the next frame.
  await expect(page.locator('[data-part="cables"] [data-cable]')).toHaveCount(4);
  await expect(page.locator('[data-cable="lfo-out>vcf-cv"]')).toHaveCount(1);
  await expect.poll(() => drift(page)).toBeLessThan(2);
  const first = await drawn(page);
  await page.waitForTimeout(400);
  expect(await drawn(page)).toEqual(first);
  expect(errors).toEqual([]);
});

test("in forced colours the cables take the system's colours, and still sit on their ports", async ({
  page,
}) => {
  const errors = watched(page);
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await open(page);
  const strokes = () =>
    page
      .locator('[data-part="cables"] [data-cable] [data-part="body"]')
      .evaluateAll((paths) => [...new Set(paths.map((path) => getComputedStyle(path).stroke))]);
  // Every cable in the text colour, whatever colour the patch gave it.
  await expect.poll(strokes).toEqual(["rgb(255, 255, 255)"]);
  await expect.poll(() => drift(page)).toBeLessThan(2);
  // Colours forced on while the page is open: the cables are drawn again in the page's.
  await page.emulateMedia({ forcedColors: "none" });
  await expect.poll(async () => (await strokes()).length).toBeGreaterThan(1);
  await page.emulateMedia({ forcedColors: "active", colorScheme: "light" });
  await expect.poll(strokes).toEqual(["rgb(0, 0, 0)"]);
  expect(errors).toEqual([]);
});

test("in forced colours the modules draw in the system's colours: plain faces, outlined knobs, socket rings", async ({
  page,
}) => {
  const errors = watched(page);
  const looks = () =>
    page.evaluate(() => {
      const style = (element: Element | null | undefined) => getComputedStyle(element!);
      const panel = document.querySelector('[data-rack-module] [role="group"]');
      const knob = document.querySelector('[data-rack-module] [role="slider"]');
      const [, ring, skirt] = [...knob!.querySelectorAll(":scope > div")];
      const indicator = knob!.querySelector(":scope > div:last-child > div");
      const port = document.querySelector("[data-port]");
      const [washer, , , bore] = [...port!.querySelector("[data-socket]")!.children];
      return {
        face: style(panel).backgroundImage,
        faceColour: style(panel).backgroundColor,
        edge: style(panel).borderTopColor,
        skirt: style(skirt).borderTopColor,
        ring: style(ring).backgroundImage.includes("conic-gradient"),
        pointer: style(indicator).backgroundColor,
        washer: style(washer).borderTopColor,
        washerWidth: Number.parseFloat(style(washer).borderTopWidth),
        mouth: style(bore).backgroundColor,
      };
    });
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await open(page);
  const white = "rgb(255, 255, 255)";
  const black = "rgb(0, 0, 0)";
  await expect.poll(looks).toEqual({
    face: "none",
    faceColour: black,
    edge: white,
    skirt: white,
    ring: true,
    pointer: white,
    washer: white,
    washerWidth: expect.any(Number),
    mouth: white,
  });
  expect((await looks()).washerWidth).toBeGreaterThanOrEqual(1);
  // A light colour scheme turns every line dark, on light panels too.
  await page.emulateMedia({ forcedColors: "active", colorScheme: "light" });
  await expect.poll(looks).toMatchObject({
    face: "none",
    faceColour: white,
    edge: black,
    skirt: black,
    pointer: black,
    washer: black,
    mouth: black,
  });
  // Focus is drawn in the system's highlight.
  await port(page, "Filter in").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const highlight = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.color = "Highlight";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.activeElement!).outlineColor))
    .toBe(highlight);
  expect(errors).toEqual([]);
});

test("in forced colours the Filter and Envelope screens draw in the system's colours", async ({
  page,
}) => {
  const errors = watched(page);
  const looks = () =>
    page.evaluate(() =>
      ["Filter", "Envelope"].map((name) => {
        const screen = document.querySelector(
          `[data-rack-module] [role="group"][aria-label="${name}"] svg[role="img"]`,
        )!;
        const trace = screen.querySelector("path:last-of-type")!;
        const legend = screen.querySelector("text");
        return {
          glass: getComputedStyle(screen).backgroundColor,
          edge: getComputedStyle(screen).borderTopColor,
          trace: getComputedStyle(trace).stroke,
          legend: legend === null ? null : getComputedStyle(legend).fill,
        };
      }),
    );
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await open(page);
  const white = "rgb(255, 255, 255)";
  const black = "rgb(0, 0, 0)";
  await expect.poll(looks).toEqual([
    { glass: black, edge: white, trace: white, legend: white },
    { glass: black, edge: white, trace: white, legend: null },
  ]);
  await page.emulateMedia({ forcedColors: "active", colorScheme: "light" });
  await expect.poll(looks).toEqual([
    { glass: white, edge: black, trace: black, legend: black },
    { glass: white, edge: black, trace: black, legend: null },
  ]);
  expect(errors).toEqual([]);
});

test("dims or hides the patched cables, keeps the one in hand seen, and still patches", async ({
  page,
}) => {
  const errors = watched(page);
  await open(page);
  const looks = (key: string) =>
    page.locator(`[data-cable="${key}"]`).evaluate((group) => {
      const style = getComputedStyle(group);
      return [style.opacity, style.visibility];
    });
  const bank = page.getByRole("group", { name: "Cables" });
  await bank.getByRole("button", { name: "Dimmed" }).click();
  await expect.poll(() => looks("vcf-out>mix-1")).toEqual(["0.3", "visible"]);
  await bank.getByRole("button", { name: "Hidden" }).click();
  await expect.poll(() => looks("vcf-out>mix-1")).toEqual(["1", "hidden"]);
  // A cable taken up while the others are hidden is seen, and goes in as ever.
  await port(page, "LFO out").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => looks("held")).toEqual(["1", "visible"]);
  await port(page, "Mixer in 2").focus();
  await page.keyboard.press("Enter");
  await expect(cable(page, "LFO out to Mixer in 2")).toHaveCount(1);
  await expect.poll(() => looks("lfo-out>mix-2")).toEqual(["1", "hidden"]);
  await bank.getByRole("button", { name: "Shown" }).click();
  await expect.poll(() => looks("lfo-out>mix-2")).toEqual(["1", "visible"]);
  await expect.poll(() => drift(page)).toBeLessThan(2);
  expect(errors).toEqual([]);
});

test("shows where a dragged file can go, lights the module under it, and says what was dropped", async ({
  page,
}) => {
  const errors = watched(page);
  await open(page);
  // A file dragged from the desktop, as the browser delivers it.
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["[preset]"], "nebula.milk"));
    return data;
  });
  const drag = (selector: string, type: string) =>
    page.locator(selector).first().dispatchEvent(type, { dataTransfer: transfer });
  const oscillator = '[data-rack-module="osc"] [data-units]';
  const wells = page.locator("[data-drop-well]");
  await expect(wells).toHaveCount(6);
  await expect(page.locator('[data-drop-well="Hidden"]')).toHaveCount(6);
  await drag(oscillator, "dragenter");
  await drag(oscillator, "dragover");
  await expect(page.locator('[data-rack-module="osc"] [data-drop-well="Over"]')).toBeVisible();
  await expect(page.locator('[data-rack-module="osc"] [data-drop-well]')).toHaveText("Drop a file");
  await drag(oscillator, "drop");
  await expect(page.locator("[data-voice-status]")).toContainText(
    "Oscillator took nebula.milk. This story keeps no files.",
  );
  await expect(page.locator('[data-drop-well="Hidden"]')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test("prints each normalled socket's default, lists the defaults, and drops one when a cable goes in", async ({
  page,
}) => {
  const errors = watched(page);
  await open(page);
  await preset(page, "Empty").click();
  const marks = page.locator("[data-normal-from]");
  const defaults = page.getByRole("list", { name: "Defaults" }).getByRole("listitem");
  await expect(marks).toHaveCount(3);
  await expect(defaults).toHaveCount(3);
  // The mixer is in the row below the filter, so its line points down, and says "VCF".
  const mixer = page.locator('[data-normal-from="vcf"]');
  await expect(mixer.locator("[data-normal]")).toHaveAttribute("data-normal", "Down");
  await expect(mixer).toContainText("vcf", { ignoreCase: true });
  await expect(
    page.getByRole("button", { name: "Mixer in 1, taking Filter out by default" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Oscillator saw out" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Mixer in 1, taking Filter out by default" }).focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(
    "Oscillator saw out to Mixer in 1, in place of its default, Filter out.",
  );
  await expect(marks).toHaveCount(2);
  await expect(defaults).toHaveCount(2);
  expect(errors).toEqual([]);
});
