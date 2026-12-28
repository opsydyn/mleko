"""Verify the actual Web Audio graph with sample-level offline renders in Chromium."""
import argparse
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
TEST = r"""async score => {
  /* Transport modules */
  const engine = window.mleko.engine;
  const active = engine.current;
  const analysis = createAnalysis(engine.wasm), weave = createWeave(engine.wasm);
  const planFor = code => {
    const plan = engine.check(code);
    if (plan.kind !== 'weave') throw Error(plan.message || 'Expected a Weave plan');
    return plan.weave;
  };
  const loop = planFor(score);
  const oneShot = planFor(score.replace('loop: true', 'loop: false'));
  const routes = planFor(score.replace('fade: 5ms', 'fade: 0ms'));
  if (engine.current !== active) throw Error('A preview replaced the live score');
  const rate = 48000, frames = 4800;
  // Distinct per-channel sample indices let us detect skipped or repeated frames.
  const left = Float32Array.from({length: frames}, (_, i) => .25 + i / 16384);
  const right = Float32Array.from({length: frames}, (_, i) => -.125 + i / 65536);
  const track = {left, right, channels: 2, frames, rate};
  const clip = {at: 43, length: 4093}; // deliberately unaligned with a render quantum
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const reference = [left.slice(), right.slice()];
  const report = {};

  async function render(name, n, passage, plan, offset, switches, expected) {
    const ctx = new OfflineAudioContext(2, n, rate);
    const ended = [];
    const player = createTransport(analysis, weave, isClip => ended.push(isClip), () => ctx);
    // Offline contexts cannot resume before startRendering. Only bypass the
    // live device unlock, then use real Web Audio nodes, clock and automation.
    ctx.resume = async () => {};
    await player.init();
    delete ctx.resume;
    const id = player.start(track, passage, plan, offset);
    const pauses = switches.map(([at]) => ctx.suspend(at / rate));
    const result = ctx.startRendering();
    for (const [i, [at, mode, ms]] of switches.entries()) {
      await pauses[i];
      check(Math.round(ctx.currentTime * rate) === at, 'Unexpected suspension time');
      player.route(mode, ms);
      check(player.monitor === mode && player.serial === id && player.playing, 'Monitor restarted source');
      check(Math.abs(player.frame() - ((offset + at) % clip.length)) <= 1, 'Position jumped');
      await ctx.resume();
    }
    const buffer = await result;
    let maxError = 0;
    for (let c = 0; c < 2; c++) {
      const out = buffer.getChannelData(c);
      for (let i = 0; i < n; i++) {
        const want = expected(i, c);
        const error = Math.abs(out[i] - want);
        if (!(error <= 1e-6)) throw Error(`${name} channel ${c} frame ${i} expected ${want}, got ${out[i]}`);
        maxError = Math.max(maxError, error);
      }
      const original = c ? right : left;
      check(reference[c].every((v, i) => v === original[i]), 'Source was modified');
    }
    // AudioBufferSourceNode dispatches ended as a separate task.
    for (let i = 0; !plan.loop && !ended.length && i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    if (plan.loop) check(player.playing && !ended.length, 'Loop stopped');
    else check(!player.playing && ended.length === 1 && ended[0] === !!passage, 'Missing or duplicate end');
    report[name] = {frames: n, maxError};
  }

  function faded(i, c) {
    const p = i % clip.length;
    const edge = Math.min(p, clip.length - 1 - p, 240);
    return reference[c][clip.at + p] * (.5 - .5 * Math.cos(Math.PI * edge / 240));
  }
  await render('loop', 3 * clip.length + 127, clip, loop, 0, [], faded);
  await render('oneShot', clip.length + 512, clip, oneShot, 0, [],
    (i, c) => i < clip.length ? faded(i, c) : 0);
  await render('fullTrack', frames + 512, null, oneShot, 0, [],
    (i, c) => i < frames ? reference[c][i] * Math.min(1, i / 240) : 0);

  // Compare each output sample to an independent linear monitor mix while
  // the source traverses loop boundaries, starting from a nonzero offset.
  const ms = routes.ramp;
  const changes = [[1024, 'mono', ms], [2048, 'side', ms], [3840, 'stereo', ms],
                   [5120, 'mono', ms], [5376, 'side', ms], [5632, 'stereo', ms]];
  const offset = 91;
  await render('routes', 9000, clip, routes, offset, changes, (i, c) => {
    const p = clip.at + ((i + offset) % clip.length);
    const l = reference[0][p], r = reference[1][p];
    const mix = {stereo: c ? r : l, mono: (l + r) / 2, side: (l - r) / 2};
    let value = mix.stereo;
    for (const [j, [at, mode, ms]] of changes.entries()) {
      if (i < at) break;
      // When interrupted, Chromium reports the gain of the last rendered
      // sample in AudioParam.value. The next ramp holds that starting value.
      const end = Math.min(i, (changes[j + 1]?.[0] ?? Infinity) - 1);
      value += (mix[mode] - value) * Math.min(1, (end - at) * 1000 / (ms * rate));
    }
    return value * Math.min(1, i / 240);
  });
  return report;
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", default=shutil.which("chromium"))
    args = parser.parse_args()
    modules = "\n".join(
        (ROOT / f"weave/src/{name}.mjs").read_text().replace("export function ", "function ")
        for name in ("analysis", "weave", "transport")
    )
    test = TEST.replace("/* Transport modules */", modules)
    with sync_playwright() as pw, pw.chromium.launch(
        executable_path=args.browser, args=["--mute-audio"]
    ) as browser:
        page = browser.new_page(offline=True)
        page.set_content((ROOT / "dist/Mleko.html").read_text())
        page.wait_for_function("() => !!window.mleko?.engine?.current")
        renders = page.evaluate(test, (ROOT / "Taffeta.mleko").read_text())
        print(json.dumps({"browser": browser.version, "renders": renders}, indent=2))


if __name__ == "__main__":
    main()
