import { expect, test } from "@playwright/test";

// The DJ desk is one pane of glass: at any size all of it shows at once and nothing scrolls.
const screens = [
  { name: "a desktop", width: 1920, height: 1080, layout: "Wide" },
  { name: "a laptop", width: 1440, height: 900, layout: "Wide" },
  { name: "a short laptop", width: 1280, height: 720, layout: "Wide" },
  { name: "a 4:3 tablet", width: 1024, height: 768, layout: "Wide" },
  { name: "a small window", width: 900, height: 500, layout: "Low" },
  { name: "a phone on its side", width: 844, height: 390, layout: "Low" },
  { name: "a small phone on its side", width: 667, height: 375, layout: "Low" },
  { name: "a square window", width: 700, height: 700, layout: "Square" },
  { name: "a tablet held upright", width: 768, height: 1024, layout: "Square" },
  { name: "a phone", width: 390, height: 844, layout: "Tall" },
] as const;

for (const screen of screens)
  for (const platter of ["Classic", "Turntable"] as const)
    test(`the whole desk shows without scrolling on ${screen.name} with ${platter} platters`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: screen.width, height: screen.height });
      await page.goto("/");
      await page.getByRole("button", { name: "DJ", exact: true }).click();
      const desk = page.locator(".dj-desk");
      await expect(desk).toHaveAttribute("data-layout", screen.layout);
      // Pressing a printed position on the library's switch goes straight to it.
      await page
        .getByRole("slider", { name: "Platter style" })
        .getByText(platter, { exact: true })
        .click();
      await expect(desk).toHaveAttribute("data-platter", platter);

      const measured = await page.evaluate(() => {
        const root = document.documentElement;
        const main = document.querySelector("main")!.getBoundingClientRect();
        const outside = (inner: DOMRect, outer: DOMRect) =>
          inner.width > 0 &&
          (inner.bottom > outer.bottom + 1 ||
            inner.right > outer.right + 1 ||
            inner.top < outer.top - 1 ||
            inner.left < outer.left - 1);
        const name = (element: Element) =>
          element.getAttribute("aria-label") ?? (element.className || element.tagName);
        // Every card lies inside the page, and every control inside its card.
        const cards = [...document.querySelectorAll(".dj-card, .dj-routing")];
        const controls = "button, select, label, [role=slider], [role=spinbutton], [role=meter]";
        return {
          scrolls: root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth,
          cards: cards.length,
          cardsOutside: cards
            .filter((card) => outside(card.getBoundingClientRect(), main))
            .map(name),
          controlsOutside: cards.flatMap((card) =>
            [...card.querySelectorAll(controls)]
              .filter((control) =>
                outside(control.getBoundingClientRect(), card.getBoundingClientRect()),
              )
              .map(name),
          ),
          picture: document.querySelector("#dj-program-slot")!.getBoundingClientRect().height,
        };
      });
      expect(measured.cards).toBe(7);
      expect(measured).toMatchObject({ scrolls: false, cardsOutside: [], controlsOutside: [] });
      // The picture keeps a share of even the smallest screen.
      expect(measured.picture).toBeGreaterThan(screen.height * 0.08);
    });
