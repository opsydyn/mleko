"""Alternate bounded and unbounded warp on the same bundle for 4K misses."""
from pathlib import Path
from statistics import median
import json
import subprocess
import sys

here = Path(__file__).resolve().parent
out, pack = [Path(x).resolve() for x in sys.argv[1:]]
study = json.loads((out / "measurements.json").read_text())
browser = (here / "browser.mjs").read_text()
anchor = "    await route.fulfill({ response, body: src });"
assert browser.count(anchor) == 1
control = browser.replace(anchor, """
    const gate = 'e.warpRange===`bounded`';
    assert.equal(src.split(gate).length, 2);
    src = src.replace(gate, "false");
""" + anchor)
for row in study["rows"]:
    if row["width"] != 3840 or row["web"]["p95"] <= 1000/60:
        continue
    index = row["index"]
    results = []
    for enabled in [True, False, False, True, False, True, True, False]:
        proc = subprocess.run(["node", "--input-type=module", "-", out, pack, str(index), "3840", "150"],
                              text=True, input=browser if enabled else control,
                              cwd=here, capture_output=True)
        if proc.returncode:
            raise RuntimeError(proc.stderr)
        raw = list(map(float, proc.stdout.split()))
        assert len(raw) == 150 and min(raw) > 0
        ms = sorted(raw[30:])
        results.append(dict(bounded=enabled, raw=raw, meta=json.loads(proc.stderr),
                            p95=ms[113], over=sum(t > 1000/60 for t in ms)))
        print(index+1, enabled, round(ms[113], 2), results[-1]["over"], flush=True)
    with (out/f"repeat-{index+1}.json").open("x") as f:
        json.dump(dict(name=row["name"], runs=results), f, indent=2)
        f.write("\n")
    for flag in [True, False]:
        print(flag, median(r["p95"] for r in results if r["bounded"] == flag))
