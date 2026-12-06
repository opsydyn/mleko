import { expect, test, type Page } from "@playwright/test";

// A choice on the Player's setup panel: open it, press the switch's printed position, close it.
const dress = async (page: Page, label: string, option: string) => {
  const setup = page.getByRole("button", { name: "Player setup" });
  await setup.click();
  await page
    .getByRole("slider", { name: label, exact: true })
    .getByText(option, { exact: true })
    .click();
  await setup.click();
};

test("the pilot follows the local beat at the output playhead", async ({ page }) => {
  const delay = 0.14;
  await page.addInitScript((delay) => {
    // A deterministic decoder fixture. The last twenty seconds shift the beat from
    // 40 to 260 ms, so the whole-track phase disagrees with the local beat grid.
    AudioContext.prototype.decodeAudioData = async function () {
      const rate = this.sampleRate;
      const buffer = this.createBuffer(1, rate * 60, rate);
      const pcm = buffer.getChannelData(0);
      for (let beat = 0; beat < 120; beat++) {
        const at = Math.round(rate * (beat * 0.5 + (beat < 80 ? 0.04 : 0.26)));
        for (let i = 0; i < 2400; i++) pcm[at + i] = 0.5 * Math.sin(i * 0.91) * Math.exp(-i / 500);
      }
      return buffer;
    };
    AudioContext.prototype.getOutputTimestamp = function () {
      return {
        contextTime: Math.max(0, this.currentTime - delay),
        performanceTime: performance.now(),
      };
    };
    // Observe the actual source position independently of the meter and GPU.
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args);
        if (args[1] === "platter")
          this.port.addEventListener("message", ({ data }) => {
            Reflect.set(window, "pilotSourceTime", data.seconds);
          });
      }
    };
  }, delay);
  await page.setViewportSize({ width: 960, height: 1100 });
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await dress(page, "Case", "Stack");
  const file = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;
  await page.getByLabel("MP3 audio").setInputFiles(file);
  await expect(page.getByRole("status")).toContainText("ready");
  const waveform = page.getByRole("slider", { name: "Track position", exact: true });
  const width = await waveform.evaluate((el) => el.getBoundingClientRect().width);
  await waveform.click({ position: { x: Math.round(width * 0.8), y: 8 } });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // Allow the motor to reach 1× after the cue, so the output playhead is exactly
  // one device delay behind the render head, within a worklet report interval.
  await page.waitForFunction(() => Reflect.get(window, "pilotSourceTime") >= 49.5);
  const counts = await page.evaluate(async (delay) => {
    let lit = 0,
      dark = 0,
      seenOn = 0,
      seenOff = 0;
    const until: number = Reflect.get(window, "pilotSourceTime") + 2.5;
    while (Reflect.get(window, "pilotSourceTime") < until) {
      await new Promise(requestAnimationFrame);
      const audible = Reflect.get(window, "pilotSourceTime") - delay;
      const phase = (audible - 0.26) % 0.5;
      const lamp = document.querySelector("[data-mod-pilot]")!.hasAttribute("data-lit");
      // Sample well inside the lamp's 125 ms pulse or its dark interval, allowing
      // for DOM presentation and the worklet report's two-quantum cadence.
      if (phase >= 0.045 && phase <= 0.085) {
        seenOn++;
        if (lamp) lit++;
      }
      if (phase >= 0.27 && phase <= 0.33) {
        seenOff++;
        if (!lamp) dark++;
      }
    }
    return { lit, dark, seenOn, seenOff };
  }, delay);
  expect(counts.seenOn).toBeGreaterThan(3);
  expect(counts.seenOff).toBeGreaterThan(3);
  expect(counts.lit / counts.seenOn).toBeGreaterThan(0.8);
  expect(counts.dark / counts.seenOff).toBeGreaterThan(0.8);
});
