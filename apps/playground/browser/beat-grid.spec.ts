import { test, expect, type Locator } from "@playwright/test";

const tone = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;

// Each tier of a waveform's grid: how tall it is drawn, the width it wants before it is
// drawn at all, and where along a drawing 1000 wide its lines stand.
const tiers = (wave: Locator) =>
  wave.evaluate((bar) =>
    [...bar.querySelectorAll("[data-tier]")].map((layer) => ({
      tier: layer.getAttribute("data-tier")!,
      height: layer.getBoundingClientRect().height,
      room: parseFloat(getComputedStyle(layer).getPropertyValue("--waveform-grid-room")),
      width: bar.getBoundingClientRect().width,
      lines: [
        ...new Set(
          [
            ...layer
              .querySelector("path")!
              .getAttribute("d")!
              .matchAll(/M([\d.]+) /g),
          ].map((found) => Number(found[1])),
        ),
      ],
    })),
  );
const lines = (drawn: Awaited<ReturnType<typeof tiers>>) =>
  drawn.flatMap((tier) => tier.lines).toSorted((a, b) => a - b);

test("grids a track's waveform on its beats, and draws only the lines there is room for", async ({
  page,
}) => {
  // Whatever is loaded decodes to 22 seconds of clicks at 128 a minute, the first at 0.2s.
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
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Ready");
  const player = page.getByRole("slider", { name: "Track position" });
  await expect(player).not.toHaveAttribute("data-grid");
  await page.getByLabel("MP3 audio").setInputFiles(tone);
  await expect(page.getByRole("status")).toContainText("left-tone.mp3 ready");
  await expect(player).toHaveAttribute("data-grid", "");
  const drawn = await tiers(player);
  // Every beat of the track has its line, each where its click is: 0.2s and every
  // 60/128 s after it, to within a hundredth of a second.
  const found = lines(drawn).map((x) => (x / 1000) * 22);
  expect(found.length).toBeGreaterThanOrEqual(46);
  expect(found.length).toBeLessThanOrEqual(47);
  const first = found[0]!;
  expect(Math.abs(first - 0.2)).toBeLessThan(0.01);
  for (const [index, at] of found.entries())
    expect(Math.abs(at - (first + (index * 60) / 128))).toBeLessThan(0.01);
  // A tier stands the bar's full height where the bar is wider than its lines need, and
  // is not there at all where it is narrower.
  for (const tier of drawn)
    expect(tier.height > 0, `${tier.tier} at ${tier.width}px wanting ${tier.room}px`).toBe(
      tier.width > tier.room,
    );
  // The Player's bar has room for every beat of so short a track.
  expect(drawn.find((tier) => tier.tier === "Beat")!.height).toBeGreaterThan(0);

  // The desk's deck carries the same grid on a narrower bar, which has not the room.
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const deck = page.getByRole("slider", { name: "Deck A position" });
  await expect(deck).toHaveAttribute("data-grid", "");
  const narrow = await tiers(deck);
  expect(lines(narrow)).toEqual(lines(drawn));
  for (const tier of narrow) expect(tier.height > 0).toBe(tier.width > tier.room);
  expect(narrow.find((tier) => tier.tier === "Beat")!.height).toBe(0);
  expect(narrow.find((tier) => tier.tier === "Phrase")!.height).toBeGreaterThan(0);
  // Counted in double time there is a beat between each two.
  await page
    .getByRole("slider", { name: "Beat count for deck A" })
    .getByText("2×", { exact: true })
    .click();
  await expect.poll(async () => lines(await tiers(deck)).length).toBe(found.length * 2);
  await page
    .getByRole("slider", { name: "Beat count for deck A" })
    .getByText("1×", { exact: true })
    .click();
  await expect.poll(async () => lines(await tiers(deck)).length).toBe(found.length);

  // Bars are counted from the first beat until the DJ says where bar 1 is. A tenth of
  // the way in is 2.2s, and the beat nearest it is the fifth, at 2.075s.
  const phrase = async () => (await tiers(deck)).find((tier) => tier.tier === "Phrase")!.lines;
  expect(Math.abs((await phrase())[0]! - (first / 22) * 1000)).toBeLessThan(0.5);
  const bar1 = page.getByRole("button", { name: "Set bar 1 at the playhead on deck A" });
  await deck.press("PageUp");
  await bar1.click();
  await expect(page.getByRole("status")).toContainText("Deck A · bars counted from");
  await expect
    .poll(async () => Math.abs((await phrase())[0]! - ((first + (4 * 60) / 128) / 22) * 1000))
    .toBeLessThan(0.5);
  // An empty deck has no beat, and so no grid.
  await expect(page.getByRole("slider", { name: "Deck B position" })).not.toHaveAttribute(
    "data-grid",
  );
});
