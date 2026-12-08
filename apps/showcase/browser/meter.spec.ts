import { expect, test } from "@playwright/test";

// The Level meter story, built, in Chrome, under forced colours: the browser grounds every
// lamp's colour in Canvas and drops its glow, so only the meter's own rules keep it seen.

test("in forced colours the meter's lamps are outlines, filled in the text colour when lit", async ({
  page,
}) => {
  const errors: Array<string> = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const meter = page.getByRole("meter").first();
  const looks = () =>
    meter.evaluate((ladder) => {
      const system = (colour: string) => {
        const probe = document.createElement("div");
        probe.style.color = colour;
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      const lamps = [...ladder.children].map((lamp) => getComputedStyle(lamp));
      const lit = [...ladder.children].map((lamp) => lamp.hasAttribute("data-lit"));
      return {
        edge: getComputedStyle(ladder).borderTopColor === system("CanvasText"),
        outlined: lamps.every(
          (lamp) =>
            lamp.borderTopColor === system("CanvasText") ||
            lamp.borderTopColor === system("Highlight"),
        ),
        someLit: lit.some(Boolean),
        litFilled: lamps.every(
          (lamp, i) => !lit[i] || lamp.backgroundColor === system("CanvasText"),
        ),
        unlitPlain: lamps.every(
          (lamp, i) =>
            lit[i] ||
            lamp.backgroundColor === system("Canvas") ||
            lamp.backgroundColor === system("Highlight"),
        ),
      };
    });
  const all = { edge: true, outlined: true, someLit: true, litFilled: true, unlitPlain: true };
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ forcedColors: "active", colorScheme });
    // vite preview serves a folder's page only with its trailing slash.
    await page.goto("/meter/");
    await meter.waitFor();
    await expect.poll(looks).toEqual(all);
  }
  expect(errors).toEqual([]);
});
