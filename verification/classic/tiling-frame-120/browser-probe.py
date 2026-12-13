"""Install the frame-120 probes in a disposable baseline checkout."""
from pathlib import Path
import subprocess
import sys

checkout = Path(sys.argv[1]).resolve()
evidence = Path(__file__).resolve().parent.parent
prior = evidence / "tiling-frame-39"
for patch, filters in [
    (evidence / "tiling-the-tube" / "browser.patch", ["--include=packages/webgpu/src/graph-session.ts"]),
    (prior / "stage-readback.patch", []),
]:
    subprocess.run(["git", "apply", *filters, str(patch)], cwd=checkout, check=True)
subprocess.run([sys.executable, str(prior / "fragment-controls.py"), str(checkout)], check=True)
source = (prior / "causal.spec.js").read_text()

def change(original, replacement):
    global source
    if source.count(original) != 1:
        raise ValueError(f"Baseline probe no longer contains exactly one {original!r}")
    source = source.replace(original, replacement)

change("MLEKO_FRAME || 39", "MLEKO_FRAME || 120")
change('["warp", "fill", "shapes", "basic", "overlay", "blur1"]',
       '(process.env.MLEKO_STAGES || "warp,fill,shapes,basic,overlay,blur1").split(",")')
change("Array.from({ length: target - 1 }, (_, i) => i + 1)",
       'process.env.MLEKO_FRAMES ? process.env.MLEKO_FRAMES.split(",").map(Number) : Array.from({ length: target - 1 }, (_, i) => i + 1)')
# The second individual byte must be replaced on the state inherited from the first.
# Read that state on one playback and verify the upload on an identical second playback.
change("    await load(page, { n: row.frame, names: [...new Set([...keys, ...extra])], replacements }, row);",
'''    const stages = [...new Set([...keys, ...extra])];
    if (row.first) {
      const first = row.first;
      const initial = await readFile(join(stageOutput, first.frame + "-warp.rgba"));
      const reference = await readFile(join(native, first.frame + "-warp.rgba"));
      for (const [x, y, channel] of first.points) {
        const i = (y * width + x) * 4 + channel;
        initial[i] = reference[i];
      }
      async function replayFirst() {
        await load(page, { n: first.frame, names: ["warp"], replacements: {warp: initial.toString("base64")} }, row);
        await step(page, first.frame);
        expect((await read(page, "warp")).equals(initial)).toBe(true);
      }
      await replayFirst();
      await set(page, row.frame, ["warp"]);
      await step(page, row.frame);
      const inherited = await read(page, "warp");
      const second = await readFile(join(native, row.frame + "-warp.rgba"));
      for (const [x, y, channel] of row.points) {
        const i = (y * width + x) * 4 + channel;
        inherited[i] = second[i];
      }
      replacements.warp = inherited.toString("base64");
      await replayFirst();
      await set(page, row.frame, stages, replacements);
    } else {
      await load(page, { n: row.frame, names: stages, replacements }, row);
    }''')
(checkout / "apps/playground/browser/causal120.spec.js").write_text(source)
