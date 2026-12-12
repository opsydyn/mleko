"""Offline comparison against the preserved three columns. Times are separate runs."""
from pathlib import Path
from statistics import median
import json

here = Path(__file__).resolve().parent
base = here.parent / "mleko-enhanced"
def load(directory):
    return json.loads((directory / "measurements.json").read_text())

a, b, c = map(load, [base / "authentic", base / "enhanced", here])
assert a["manifest"] == b["manifest"] == c["manifest"]
assert all(len(r["rows"]) == 40 for r in (a, b, c))
for width in (1920, 3840):
    matched = []
    for left, mid, right in zip(a["rows"], b["rows"], c["rows"]):
        for key in ("index", "width", "name", "pm"):
            assert left[key] == mid[key] == right[key]
        if left["width"] == width:
            assert left["index"] == len(matched)
            matched.append((left["pm"], left["web"], mid["web"], right["web"]))
    assert len(matched) == 20
    print(width, "median p95, max p95, late steps, dark samples, identical pairs")
    for label, series in zip(("projectM", "Authentic", "Enhanced", "Bounded"), zip(*matched)):
        times = [r["p95"] for r in series]
        print(label, round(median(times), 3), max(times),
              *(sum(r[k] for r in series) for k in ("over", "dark", "frozen")))
        late = [i+1 for i, ms in enumerate(times) if ms > 1000/60]
        if late:
            print("p95 over budget in chapters", late)
    print("Chapter · mean RGB, motion, dark and identical pairs (Authentic / before / bounded)")
    for i, (_, ref, prior, bounded) in enumerate(matched, 1):
        print(i, *["/".join(f"{sample[key]:.2f}" for sample in (ref, prior, bounded))
                   for key in ("brightness", "motion", "dark", "frozen")])
    for folder in (base/"enhanced", here):
        ms = json.loads((folder / f"live-{width}.json").read_text())["ms"]
        print(folder.name, len(ms), "intervals", round(1000*len(ms)/sum(ms), 2), "Hz",
              sum(x >= 25 for x in ms), ">=25ms", max(ms), "ms max")
