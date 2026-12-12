"""Verify historical capture identity and print timing comparisons offline."""
from pathlib import Path
from statistics import median
import json
import sys

here = Path(__file__).resolve().parent
out = Path(sys.argv[1]) if len(sys.argv) > 1 else here

def read(file):
    return json.loads((out/file).read_text())

prior = json.loads((here.parent/"mleko-bounded/measurements.json").read_text())
study = read("measurements.json")
assert study["manifest"] == prior["manifest"]
assert len(study["rows"]) == len(prior["rows"]) == 40
for a, b in zip(prior["rows"], study["rows"]):
    for key in ("index","width","name","pm"):
        assert a[key] == b[key]
    assert a["web"]["hash"] == b["web"]["hash"], (a["index"], a["width"])
print("40 matching sample streams")
for width in (1920,3840):
    for table in (prior,study):
        rows = [r for r in table["rows"] if r["width"] == width]
        times = [r["web"]["p95"] for r in rows]
        print(width, "median/max", median(times), max(times), "late steps",
              sum(r["web"]["over"] for r in rows), "p95 misses",
              [r["index"]+1 for r in rows if r["web"]["p95"]>1000/60])
        print("09 / 18", times[8], times[17])
for i in (8,17):
    surfaces = read(f"surfaces-{i}.json")
    for w in (1920,3840):
        assert len(surfaces[f"before-{w}"]) == 8
        assert surfaces[f"before-{w}"] == surfaces[f"after-{w}"]
    for build, profile in [("before","base"),("after","new")]:
        runs = [run for run in read(f"paired-{i}.json") if run["build"] == build]
        assert len(runs) == 4
        for run in runs:
            assert len(run["raw"])==150 and run["p95"] == sorted(run["raw"][30:])[113]
        frames = read(f"{profile}-{i}.json")["frames"][30:]
        print(i+1,build,"paired p95",median(r["p95"] for r in runs),
              "late",sum(r["over"] for r in runs),"GPU/pass medians",
              median(r[4] for r in frames), median(r[5] for r in frames))
        ms = read(f"live-{i}-{build}.json")["ms"]
        print(len(ms),round(1000*len(ms)/sum(ms),2),"Hz",sum(t>=25 for t in ms),"gaps",max(ms))
