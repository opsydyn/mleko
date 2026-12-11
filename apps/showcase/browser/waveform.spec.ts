import { expect, test } from "@playwright/test";

// The Waveform story, built, in Chrome, under forced colours: what only a browser can say,
// as it keeps SVG paint as given and drops shadows and gradients by its own rules.

test("in forced colours the waveform draws in the system's colours, its playhead seen", async ({
  page,
}) => {
  const errors: Array<string> = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const bar = page.getByRole("slider", { name: "Track position" }).first();
  const looks = () =>
    bar.evaluate((root) => {
      const [ahead, played] = [...root.querySelectorAll(":scope > svg")];
      const playhead = root.querySelector(":scope > div:last-child")!;
      const marks = [...root.querySelectorAll<HTMLElement>(":scope > [data-part='mark']")];
      const system = (colour: string) => {
        const probe = document.createElement("div");
        probe.style.color = colour;
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      return {
        ground: getComputedStyle(root).backgroundColor === system("Canvas"),
        edge: getComputedStyle(root).borderTopColor === system("CanvasText"),
        ahead: getComputedStyle(ahead!).fill === system("CanvasText"),
        played: getComputedStyle(played!).fill === system("Highlight"),
        playhead: getComputedStyle(playhead).backgroundColor === system("CanvasText"),
        playheadEdge: getComputedStyle(playhead).outlineColor === system("Canvas"),
        // Each kept place and its tab, whatever colour it was given, in the text colour.
        marks:
          marks.length === 5 &&
          marks.every((mark) =>
            [mark, mark.firstElementChild!].every(
              (part) => getComputedStyle(part).backgroundColor === system("CanvasText"),
            ),
          ),
      };
    });
  const all = {
    ground: true,
    edge: true,
    ahead: true,
    played: true,
    playhead: true,
    playheadEdge: true,
    marks: true,
  };
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ forcedColors: "active", colorScheme });
    // vite preview serves a folder's page only with its trailing slash.
    await page.goto("/waveform/");
    await bar.waitFor();
    await expect.poll(looks).toEqual(all);
  }
  expect(errors).toEqual([]);
});

// Three of the story's marks are closer together than a tab is wide. Each hangs its tab a
// step under the one before, and a mark with room about it hangs its own from the top.
test("marks closer together than a tab hang their tabs in steps", async ({ page }) => {
  await page.goto("/waveform/");
  const bar = page.getByRole("slider", { name: "Track position" }).first();
  await bar.waitFor();
  const tabs = () =>
    bar.evaluate((root) => {
      const box = root.getBoundingClientRect();
      return [...root.querySelectorAll(":scope > [data-part='mark']")].map((mark) => {
        const tab = mark.firstElementChild!.getBoundingClientRect();
        return {
          left: Math.round(tab.left - box.left),
          top: Math.round(tab.top - box.top),
          bottom: Math.round(tab.bottom - box.top),
        };
      });
    });
  await expect.poll(async () => (await tabs()).map(({ top }) => top)).toEqual([0, 0, 4, 8, 0]);
  const drawn = await tabs();
  // The three stand within a tab's width of each other, in the order of their places.
  expect(drawn[3]!.left - drawn[1]!.left).toBeLessThan(14);
  expect(drawn[2]!.left).toBeGreaterThan(drawn[1]!.left);
  expect(drawn[3]!.left).toBeGreaterThan(drawn[2]!.left);
  // The lowest is still at the top of the bar.
  expect(drawn[3]!.bottom).toBeLessThanOrEqual(16);
});
