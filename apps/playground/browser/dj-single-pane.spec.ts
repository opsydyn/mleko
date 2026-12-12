import { expect, test, type Page } from "@playwright/test";

const tone = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;

// The DJ desk is one pane of glass: at any size all of it shows at once and nothing scrolls.
const screens = [
  { name: "a desktop", width: 1920, height: 1080, layout: "Wide" },
  { name: "a laptop", width: 1440, height: 900, layout: "Wide" },
  { name: "a short laptop", width: 1280, height: 720, layout: "Wide" },
  { name: "a 4:3 tablet", width: 1024, height: 768, layout: "Square" },
  { name: "a small laptop window", width: 960, height: 640, layout: "Low" },
  { name: "a small window", width: 900, height: 500, layout: "Low" },
  { name: "a phone on its side", width: 844, height: 390, layout: "Low" },
  { name: "a small phone on its side", width: 667, height: 375, layout: "Low" },
  { name: "a square window", width: 700, height: 700, layout: "Square" },
  { name: "a tablet held upright", width: 768, height: 1024, layout: "Square" },
  { name: "a phone", width: 390, height: 844, layout: "Tall" },
] as const;

const measure = (page: Page) =>
  page.evaluate(() => {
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
      cardsOutside: cards.filter((card) => outside(card.getBoundingClientRect(), main)).map(name),
      controlsOutside: cards.flatMap((card) =>
        [...card.querySelectorAll(controls)]
          .filter((control) =>
            outside(control.getBoundingClientRect(), card.getBoundingClientRect()),
          )
          .map(name),
      ),
      // Nothing a deck says of its track lies over the track's waveform.
      covered: [...document.querySelectorAll(".dj-summary")].flatMap((card) => {
        const wave = card.querySelector(".dj-wave")!.getBoundingClientRect();
        return [...card.querySelectorAll(".dj-facts > *")]
          .filter((fact) => {
            const box = fact.getBoundingClientRect();
            return (
              box.width > 0 &&
              box.right > wave.left + 1 &&
              box.left < wave.right - 1 &&
              box.bottom > wave.top + 1 &&
              box.top < wave.bottom - 1
            );
          })
          .map((fact) => fact.textContent ?? "");
      }),
      // Each deck's card names its track at the title's full height, with its sleeve.
      squeezed: [...document.querySelectorAll(".dj-summary")].flatMap((card) => {
        const row = card.querySelector(".dj-track")!.getBoundingClientRect();
        const title = card.querySelector(".dj-track-name")!;
        const sleeve = card.querySelector(".dj-sleeve")!.getBoundingClientRect();
        const short = row.height < Math.max(title.scrollHeight, sleeve.width) - 1;
        return short ? [`${card.getAttribute("aria-label")}: ${Math.round(row.height)}px`] : [];
      }),
      // No control lies over another: each pair that does, with how far.
      crowded: cards.flatMap((card) => {
        const shown = [...card.querySelectorAll("button, [role=slider], [role=switch]")]
          .map((control) => ({ control, box: control.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 2 && box.height > 2);
        return shown.flatMap((first, at) =>
          shown.slice(at + 1).flatMap((second) => {
            if (first.control.contains(second.control) || second.control.contains(first.control))
              return [];
            const across =
              Math.min(first.box.right, second.box.right) -
              Math.max(first.box.left, second.box.left);
            const down =
              Math.min(first.box.bottom, second.box.bottom) -
              Math.max(first.box.top, second.box.top);
            return across > 1.5 && down > 1.5
              ? [
                  `${name(first.control)} over ${name(second.control)}: ${Math.round(across)}×${Math.round(down)}px`,
                ]
              : [];
          }),
        );
      }),
      picture: document.querySelector("#dj-program-slot")!.getBoundingClientRect().height,
    };
  });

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
      await page.getByRole("button", { name: "Desk setup" }).click();
      await page
        .getByRole("slider", { name: "Platter style" })
        .getByText(platter, { exact: true })
        .click();
      await page.getByRole("button", { name: "Desk setup" }).click();
      await expect(desk).toHaveAttribute("data-platter", platter);

      const measured = await measure(page);
      expect(measured.cards).toBe(7);
      expect(measured).toMatchObject({
        scrolls: false,
        cardsOutside: [],
        controlsOutside: [],
        covered: [],
        squeezed: [],
        crowded: [],
      });
      // The picture keeps a share of even the smallest screen.
      expect(measured.picture).toBeGreaterThan(screen.height * 0.08);
    });

// A deck with a track says more of it than an empty one: its tempo, and how its beat is
// counted. The desk still shows whole.
for (const screen of screens)
  test(`the whole desk shows with a track on each deck on ${screen.name}`, async ({ page }) => {
    // Whatever is loaded decodes to 22 seconds of clicks at 128 a minute, so a tempo is found.
    await page.addInitScript(() => {
      AudioContext.prototype.decodeAudioData = async function () {
        const rate = this.sampleRate;
        const buffer = this.createBuffer(2, rate * 22, rate);
        const left = buffer.getChannelData(0);
        for (let beat = 0; ; beat++) {
          const start = Math.round(rate * (0.2 + (beat * 60) / 128));
          if (start + 2400 > left.length) break;
          for (let i = 0; i < 2400; i++) left[start + i] = Math.sin(i * 0.15) * Math.exp(-i / 500);
        }
        buffer.copyToChannel(left, 1);
        return buffer;
      };
    });
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await page.goto("/");
    await page.getByLabel("MP3 audio").setInputFiles(tone);
    await expect(page.getByRole("status")).toContainText("left-tone.mp3 ready");
    await page.getByRole("button", { name: "DJ", exact: true }).click();
    const desk = page.locator(".dj-desk");
    await expect(desk).toHaveAttribute("data-layout", screen.layout);
    await desk.getByLabel("Load track for deck B").setInputFiles(tone);
    for (const side of ["A", "B"])
      await expect(page.getByRole("slider", { name: "Beat count for deck " + side })).toBeVisible();
    expect(await measure(page)).toMatchObject({
      scrolls: false,
      cardsOutside: [],
      controlsOutside: [],
      covered: [],
      squeezed: [],
      crowded: [],
    });
  });
