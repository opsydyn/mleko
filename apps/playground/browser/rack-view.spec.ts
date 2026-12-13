import { expect, test, type Locator, type Page } from "@playwright/test";
import { PNG } from "pngjs";

// The Rack view on its test scene, over the Rack program, with no track.

const colourPreset = (red: number, green: number, blue: number) =>
  [
    "MILKDROP_PRESET_VERSION=201",
    "PSVERSION_COMP=2",
    "[preset00]",
    "fWaveAlpha=0",
    `comp_1=\`shader_body { ret=float3(${red},${green},${blue}); }`,
  ].join("\n");
async function centre(canvas: Locator) {
  const image = PNG.sync.read(await canvas.screenshot());
  const i = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
}
const picture = (page: Page, screen: string) =>
  page.locator(`canvas[aria-label="${screen} picture"]`);
const status = (page: Page) => page.locator("[data-rack-status] [role=status]");
const port = (page: Page, label: string) =>
  page.getByRole("button", { name: new RegExp(`^${label}(,|$)`) });
// A window that has just changed size lays the rack out again over the next frames, and
// a socket read in that time is not where the pointer will find it. Each is at rest once
// it has stood in one place for a few frames running.
const atRest = async (page: Page, ...selectors: ReadonlyArray<string>) => {
  const places = () =>
    page.evaluate(async (all) => {
      await new Promise((frame) => requestAnimationFrame(frame));
      return all.map((selector) => {
        const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      });
    }, selectors);
  let [last, still] = [await places(), 0];
  await expect
    .poll(
      async () => {
        const now = await places();
        still = JSON.stringify(now) === JSON.stringify(last) ? still + 1 : 0;
        last = now;
        return still;
      },
      { intervals: [0] },
    )
    .toBeGreaterThanOrEqual(4);
  return last;
};
const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 12, from.y + 12, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 16 });
  await page.mouse.up();
};

// The patch and module lists are in a drawer, opened from its key beside the status line.
const openLists = async (page: Page) => {
  await page.locator("[data-lists-key] button").click();
  await expect(page.locator("[data-drawer][data-drawer-open]")).toHaveCount(1);
};
const shutLists = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-drawer][data-drawer-open]")).toHaveCount(0);
};

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?scene=rack-view");
  await expect(page.getByRole("status").first()).toHaveText("Ready");
  return errors;
}
const load = (page: Page, milk: string, name: string, text: string) =>
  page
    .locator(`input[aria-label="Load a preset into Milk ${milk}"]`)
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });

test("opens with three screens, every socket on its default, and the defaults listed", async ({
  page,
}) => {
  const errors = await open(page);
  for (const screen of ["Main", "Monitor 1", "Monitor 2"])
    await expect(page.locator(`[data-screen="${screen}"] canvas`)).toHaveCount(1);
  await expect(page.locator("[data-normal-from]")).toHaveCount(8);
  await openLists(page);
  await expect(page.getByRole("list", { name: "Defaults" }).getByRole("listitem")).toHaveCount(8);
  await expect(port(page, "Main in")).toHaveAccessibleName("Main in, taking Mix out by default");
  // Every Milk reaches a screen, so all three run.
  for (const milk of ["A", "B", "C"])
    await expect(page.getByRole("img", { name: `Milk ${milk} running` })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("reaches every socket by keyboard, and patches by keyboard", async ({ page }) => {
  const errors = await open(page);
  // Main shows the Mix of A and B, opened at its centre: both red, so Main is red.
  await load(page, "A", "red.milk", colourPreset(1, 0, 0));
  await load(page, "B", "red-too.milk", colourPreset(1, 0, 0));
  await load(page, "C", "green.milk", colourPreset(0, 1, 0));
  await expect(page.getByTitle("green.milk").first()).toBeVisible();
  await expect.poll(() => centre(picture(page, "Main"))).toEqual([255, 0, 0]);
  // Each of the fifteen sockets takes the focus.
  const sockets = page.locator("[data-port]");
  await expect(sockets).toHaveCount(15);
  const ids = await sockets.evaluateAll((all) => all.map((each) => each.getAttribute("data-port")));
  for (const id of ids) {
    await page.locator(`[data-port="${id}"]`).focus();
    await expect(page.locator(`[data-port="${id}"]`)).toBeFocused();
  }
  await port(page, "Milk C picture out").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(/^Holding a cable from Milk C picture out/);
  await port(page, "Main in").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(
    "Milk C picture out to Main in, in place of its default, Mix out.",
  );
  await expect.poll(() => centre(picture(page, "Main"))).toEqual([0, 255, 0]);
  // Nothing shows Milk B now, so it sleeps.
  await expect(page.getByRole("img", { name: "Milk B asleep" })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("refuses the Mix its own picture", async ({ page }) => {
  const errors = await open(page);
  await port(page, "Mix out").focus();
  await page.keyboard.press("Enter");
  await port(page, "Mix A in").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(
    "Mix cannot take its own picture. Choose another input, or press Escape.",
  );
  await page.keyboard.press("Escape");
  await expect(status(page)).toHaveText("Put the cable down.");
  expect(errors).toEqual([]);
});

test("patches by pointer, a drag from an output to an input", async ({ page }) => {
  const errors = await open(page);
  await load(page, "B", "blue.milk", colourPreset(0, 0, 1));
  await expect(page.getByTitle("blue.milk").first()).toBeVisible();
  // Both rows of the rack in view at once, as a hand would need them.
  await page.setViewportSize({ width: 1280, height: 1300 });
  await page.locator("[data-rack]").evaluate((rack) => rack.scrollIntoView({ block: "start" }));
  const [from, to] = await atRest(page, '[data-port="milk-b-out"]', '[data-port="monitor-1-in"]');
  await drag(page, from!, to!);
  await expect(page.locator('[data-cable="milk-b-out>monitor-1-in"]')).toHaveCount(1);
  await expect.poll(() => centre(picture(page, "Monitor 1"))).toEqual([0, 0, 255]);
  expect(errors).toEqual([]);
});

test("takes a dropped preset on a Milk, and refuses it on the Track", async ({ page }) => {
  const errors = await open(page);
  const transfer = await page.evaluateHandle(
    (text) => {
      const data = new DataTransfer();
      data.items.add(new File([text], "green.milk"));
      return data;
    },
    colourPreset(0, 1, 0),
  );
  const dragOver = async (module: string) => {
    const target = page.locator(`[data-rack-module="${module}"] [data-units]`).first();
    await target.dispatchEvent("dragenter", { dataTransfer: transfer });
    await target.dispatchEvent("dragover", { dataTransfer: transfer });
    return target;
  };
  const track = await dragOver("track");
  await expect(page.locator('[data-rack-module="track"] [data-drop-well="Over"]')).toBeVisible();
  await track.dispatchEvent("drop", { dataTransfer: transfer });
  await expect(status(page)).toHaveText("Track takes an MP3. green.milk is not one.");
  const milk = await dragOver("milk-a");
  await milk.dispatchEvent("drop", { dataTransfer: transfer });
  await expect.poll(() => centre(picture(page, "Monitor 1"))).toEqual([0, 255, 0]);
  await expect(page.getByTitle("green.milk").first()).toBeVisible();
  await expect(page.locator('[data-drop-well="Over"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("shows a patch on its monitor at the very next frame", async ({ page }) => {
  const errors = await open(page);
  await load(page, "A", "red.milk", colourPreset(1, 0, 0));
  await load(page, "C", "green.milk", colourPreset(0, 1, 0));
  await expect.poll(() => centre(picture(page, "Monitor 2"))).toEqual([0, 255, 0]);
  for (const [from, colour] of [
    ["milk-a-out", "255,0,0"],
    ["milk-c-out", "0,255,0"],
    ["milk-a-out", "255,0,0"],
  ] as const) {
    await page.locator(`[data-port="${from}"]`).focus();
    await page.keyboard.press("Enter");
    await page.locator('[data-port="monitor-2-in"]').focus();
    // Read inside each animation frame, after the program has drawn it: the frame before
    // the patch, then the frames after it, the patch landing between them.
    const frames = await page.evaluate(async () => {
      const screen = document.querySelector<HTMLCanvasElement>(
        'canvas[aria-label="Monitor 2 picture"]',
      )!;
      const probe = document.createElement("canvas");
      probe.width = probe.height = 1;
      const pen = probe.getContext("2d", { willReadFrequently: true })!;
      const read = () => {
        pen.drawImage(screen, screen.width / 2, screen.height / 2, 1, 1, 0, 0, 1, 1);
        return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].join(",");
      };
      const frame = () => new Promise<string>((done) => requestAnimationFrame(() => done(read())));
      const before = await frame();
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
      return [before, await frame(), await frame()];
    });
    expect(frames[0]).not.toBe(colour);
    expect(frames.slice(1)).toEqual([colour, colour]);
  }
  expect(errors).toEqual([]);
});

test("opens with two pictures mixed on Main and the third waiting on a monitor", async ({
  page,
}) => {
  const errors = await open(page);
  await load(page, "A", "red.milk", colourPreset(1, 0, 0));
  await load(page, "B", "blue.milk", colourPreset(0, 0, 1));
  await load(page, "C", "green.milk", colourPreset(0, 1, 0));
  await expect(page.getByRole("slider", { name: "Mix", exact: true })).toHaveAttribute(
    "aria-valuenow",
    "0.5",
  );
  // Half of each: red and blue both show on Main, and neither is whole.
  await expect
    .poll(async () => {
      const [red, green, blue] = await centre(picture(page, "Main"));
      return red! > 60 && red! < 200 && blue! > 60 && blue! < 200 && green! < 20;
    })
    .toBe(true);
  await expect.poll(() => centre(picture(page, "Monitor 2"))).toEqual([0, 255, 0]);
  expect(errors).toEqual([]);
});

// The Track says what is playing beside its sleeve, and its waveform, which is its seek
// bar and keeps a finger's height, lies clear of the keys under it on the shortest panel.
for (const width of [320, 390, 1280] as const)
  test(`the Track shows its title and keeps its waveform off its keys, ${width} wide`, async ({
    page,
  }) => {
    const errors = await open(page);
    await page.setViewportSize({ width, height: 900 });
    const track = page.locator('[data-rack-module="track"]');
    const measured = () =>
      track.evaluate((module) => {
        const box = (element: Element) => element.getBoundingClientRect();
        const panel = box(module);
        const title = box(module.querySelector("[data-track-title] [data-ticker]")!);
        const sleeve = box(module.querySelector('[aria-label^="Track artwork"]')!);
        const wave = box(module.querySelector('[role="slider"][aria-label^="Track position"]')!);
        const slot = box(module.querySelector("label")!);
        const keys = box(module.querySelector('[aria-label="Playback"]')!);
        return {
          // The title has a line of its own width, inside the panel, beside the sleeve.
          titled: title.width > 60 && title.left >= sleeve.right && title.right <= panel.right,
          level: title.top >= sleeve.top - 1 && title.bottom <= sleeve.bottom + 1,
          // The bar is a finger's height, under the slot and over the keys.
          tall: wave.height >= 24,
          underSlot: wave.top >= slot.bottom - 0.5,
          overKeys: wave.bottom <= keys.top + 0.5,
        };
      });
    await expect
      .poll(measured)
      .toEqual({ titled: true, level: true, tall: true, underSlot: true, overKeys: true });
    expect(errors).toEqual([]);
  });

// The Mix's fader is as long as its panel has room for: its cap stays on the panel at
// both ends of its travel, on a phone's small rack as on a desktop's.
for (const width of [320, 390, 700, 1280] as const)
  test(`the Mix's fader stays on its panel from end to end, ${width} wide`, async ({ page }) => {
    const errors = await open(page);
    await page.setViewportSize({ width, height: 900 });
    const fader = page.getByRole("slider", { name: "Mix", exact: true });
    const inside = () =>
      fader.evaluate((bar) => {
        const panel = bar.closest("[data-rack-module]")!.getBoundingClientRect();
        // The fader and every part of it, the cap at whichever end it stands.
        return [bar, ...bar.querySelectorAll("*")].every((part) => {
          const box = part.getBoundingClientRect();
          return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
        });
      });
    await expect.poll(inside).toBe(true);
    await fader.focus();
    await page.keyboard.press("End");
    await expect(fader).toHaveAttribute("aria-valuetext", "0% A, 100% B");
    await expect.poll(inside).toBe(true);
    // A wide rack keeps the fader the length it was drawn at.
    const long = await fader.evaluate((bar) => bar.getBoundingClientRect().width);
    expect(long).toBeLessThanOrEqual(130.5);
    if (width >= 700) expect(long).toBeGreaterThan(129.5);
    expect(errors).toEqual([]);
  });

// A socket is drawn at its panel's scale, and takes a press at least 24px across however
// small that is. No two sockets share any of what takes their press, and each socket's is
// on its own panel.
for (const width of [320, 360, 390, 700, 1280] as const)
  test(`every socket takes a press 24px across that no other shares, ${width} wide`, async ({
    page,
  }) => {
    const errors = await open(page);
    await page.setViewportSize({ width, height: 900 });
    const measured = () =>
      page.evaluate(() => {
        const ports = [...document.querySelectorAll<HTMLElement>("[data-port]")].map((port) => {
          const box = port.getBoundingClientRect();
          const panel = port.closest("[data-rack-module]")!.getBoundingClientRect();
          // What takes the press reaches out from the socket by its ::after's inset.
          const reach = -Number.parseFloat(getComputedStyle(port, "::after").top);
          const press = box.width + 2 * reach;
          const x = box.left + box.width / 2;
          const y = box.top + box.height / 2;
          return { id: port.dataset.port!, x, y, press, drawn: box.width, panel };
        });
        return {
          ports: ports.length,
          small: ports.filter((port) => port.press < 23.9).map((port) => port.id),
          // A socket drawn 24px or more takes the press on itself, and no further.
          padded: ports
            .filter((port) => port.drawn >= 24 && port.press > port.drawn + 0.1)
            .map((port) => port.id),
          shared: ports.flatMap((first, at) =>
            ports
              .slice(at + 1)
              .filter(
                (second) =>
                  Math.hypot(first.x - second.x, first.y - second.y) <
                  (first.press + second.press) / 2 - 0.1,
              )
              .map((second) => `${first.id} and ${second.id}`),
          ),
          off: ports
            .filter(
              (port) =>
                port.x - port.press / 2 < port.panel.left - 0.5 ||
                port.x + port.press / 2 > port.panel.right + 0.5,
            )
            .map((port) => port.id),
        };
      });
    await expect.poll(measured).toMatchObject({ small: [], padded: [], shared: [], off: [] });
    expect((await measured()).ports).toBeGreaterThan(10);
    // The reach takes the press: a press 2px outside a small socket's rim lands on it.
    if (width <= 390) {
      const port = page.locator('[data-port="mix-b-in"]');
      await port.scrollIntoViewIfNeeded();
      const box = (await port.boundingBox())!;
      const hit = await page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x!, y!)?.closest("[data-port]")?.getAttribute("data-port"),
        [box.x - 1.5, box.y + box.height / 2],
      );
      expect(hit).toBe("mix-b-in");
    }
    expect(errors).toEqual([]);
  });

// A rack is hardware: its keys, sockets and legends have sizes a finger and an eye need,
// and below the width it has on a phone 360 wide they no longer fit their panels. On a
// narrower phone the view gives the rack its own margin instead.
test("the view gives its margin to the rack where the rack would be too narrow", async ({
  page,
}) => {
  const errors = await open(page);
  // The rack fits its unit to its new width a frame after the window changes, so each
  // measure is asked for until it settles.
  const measured = async (width: number) => {
    await page.setViewportSize({ width, height: 800 });
    return page.evaluate(() => {
      const rack = document.querySelector("[data-rack]")!.getBoundingClientRect();
      const root = document.documentElement;
      return {
        rack: Math.round(rack.width),
        // The rack stands in the middle of the view, a margin on each side of it.
        left: Math.round(rack.left),
        right: Math.round(root.clientWidth - rack.right),
        scrolls: root.scrollWidth > root.clientWidth,
      };
    });
  };
  // The view's whole margin where there is room for it, then what the rack can spare.
  await expect
    .poll(() => measured(360))
    .toEqual({ rack: 336, left: 12, right: 12, scrolls: false });
  await expect
    .poll(() => measured(336))
    .toEqual({ rack: 312, left: 12, right: 12, scrolls: false });
  await expect.poll(() => measured(320)).toEqual({ rack: 312, left: 4, right: 4, scrolls: false });
  await expect.poll(() => measured(312)).toEqual({ rack: 312, left: 0, right: 0, scrolls: false });
  expect(errors).toEqual([]);
});

for (const [width, forced] of [
  [320, "none"],
  [360, "none"],
  [390, "none"],
  [600, "active"],
  [600, "none"],
  [1440, "active"],
] as const)
  test(`keeps legends off the rails and held and long cables in the rack, ${width} wide, forced colours ${forced}`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: forced });
    const errors = await open(page);
    await page.setViewportSize({ width, height: 900 });
    // Every legend on a module ends above the screws in its bottom rail.
    const overlaps = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-rack-module]")].flatMap((module) => {
        const screws = [...module.querySelectorAll("[data-screw], [data-part='screw']")].map(
          (screw) => screw.getBoundingClientRect().top,
        );
        const rail = Math.max(...screws);
        return [...module.querySelectorAll<HTMLElement>("*")]
          .filter((each) => each.children.length === 0 && each.textContent!.trim() !== "")
          .filter((each) => each.getBoundingClientRect().bottom > rail)
          .map((each) => `${module.dataset.rackModule}: ${each.textContent!.trim()}`);
      }),
    );
    expect(overlaps).toEqual([]);
    // Nothing printed on a module lies over anything else printed on it: a legend over
    // the mark of a socket's default, say, or one mark over the next. A selector's own
    // positions are printed round it, and are its to place.
    const collisions = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-rack-module]")].flatMap((module) => {
        const printed: Array<{ text: string; box: DOMRect }> = [];
        const walker = document.createTreeWalker(module, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent!.trim();
          const within = node.parentElement!;
          if (text === "" || within.closest("[role=slider]")) continue;
          if (getComputedStyle(within).display === "none") continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          if (box.width >= 1) printed.push({ text, box });
        }
        return printed.flatMap((first, at) =>
          printed
            .slice(at + 1)
            .filter(
              (second) =>
                Math.min(first.box.right, second.box.right) -
                  Math.max(first.box.left, second.box.left) >
                  0.5 &&
                Math.min(first.box.bottom, second.box.bottom) -
                  Math.max(first.box.top, second.box.top) >
                  0.5,
            )
            .map((second) => `${module.dataset.rackModule}: ${first.text} over ${second.text}`),
        );
      }),
    );
    expect(collisions).toEqual([]);
    // A cable held by keyboard from a socket at the rack's foot rests inside the rack.
    await page.locator('[data-port="milk-b-out"]').focus();
    await page.keyboard.press("Enter");
    const held = page.locator('[data-cable="held"]');
    await expect(held).toHaveCount(1);
    await expect
      .poll(async () => {
        const rack = (await page.locator("[data-rack]").boundingBox())!;
        const cable = (await held.boundingBox())!;
        return cable.y + cable.height <= rack.y + rack.height + 1;
      })
      .toBe(true);
    // A long cable patched between two sockets at the foot lies along the rail, inside the
    // rack, rather than hang out over the patch list below it.
    await page.keyboard.press("Escape");
    await openLists(page);
    for (const name of ["Remove Milk C", "Add Line in"]) {
      await page.getByRole("button", { name }).first().focus();
      await page.keyboard.press("Enter");
    }
    await shutLists(page);
    for (const name of ["Line in out", "Milk A audio in"]) {
      await page.getByRole("button", { name }).first().focus();
      await page.keyboard.press("Enter");
    }
    const long = page.locator('[data-cable="line-out>milk-a-in"]');
    await expect(long).toHaveCount(1);
    await expect
      .poll(async () => {
        const rack = (await page.locator("[data-rack]").boundingBox())!;
        const cable = (await long.boundingBox())!;
        return cable.y + cable.height - (rack.y + rack.height);
      })
      .toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

test("turns the Mix's blend and depth and the Beat's rate and shape from the keyboard", async ({
  page,
}) => {
  const errors = await open(page);
  await load(page, "A", "red.milk", colourPreset(1, 0, 0));
  await load(page, "B", "blue.milk", colourPreset(0, 0, 1));
  await expect.poll(() => centre(picture(page, "Main"))).toEqual([188, 0, 188]);
  const asked = () =>
    page.evaluate((): ReadonlyArray<string> => Reflect.get(window, "mlekoRackView").asked.slice());
  // Fade to Add: half of red plus blue laid onto red keeps red whole, and brings in blue.
  const blend = page.getByRole("slider", { name: "Blend" });
  await blend.focus();
  await page.keyboard.press("ArrowUp");
  await expect(blend).toHaveAttribute("aria-valuetext", "Add");
  await expect.poll(() => centre(picture(page, "Main"))).toEqual([255, 0, 188]);
  const depth = page.getByRole("slider", { name: "Fade depth" });
  await depth.focus();
  await page.keyboard.press("ArrowDown");
  const rate = page.getByRole("slider", { name: "Rate" });
  await rate.focus();
  await page.keyboard.press("End");
  await expect(rate).toHaveAttribute("aria-valuetext", "2 bars");
  const shape = page.getByRole("slider", { name: "Shape" });
  await shape.focus();
  await page.keyboard.press("ArrowUp");
  await expect(shape).toHaveAttribute("aria-valuetext", "Pulse");
  expect(await asked()).toEqual(expect.arrayContaining(["Blend", "Depth", "Beat"]));
  // The Beat's socket patches into the Mix's fade by keyboard, and is refused by a Milk.
  await port(page, "Beat out").focus();
  await page.keyboard.press("Enter");
  await port(page, "Milk A audio in").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(
    "Milk A listens to sound, not to a beat. Choose another input, or press Escape.",
  );
  await port(page, "Mix fade in").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Beat out to Mix fade in.");
  await expect(page.locator('[data-cable="beat-out>mix-fade-in"]')).toHaveCount(1);
  expect(errors).toEqual([]);
});
