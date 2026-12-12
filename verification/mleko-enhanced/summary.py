"""Summarise matched timings and flag large changes for visual review."""
import json
from pathlib import Path
from statistics import median
import sys

here = Path(__file__).resolve().parent
root = Path(sys.argv[1]) if len(sys.argv) > 1 else here
modes = ["authentic", "enhanced"]


def read(path):
    return json.loads(path.read_text())


prior = read(here.parent / "shared-rows-4.1.8/measurements.json")
a, b = [read(root / m / "measurements.json") for m in modes]
assert a["manifest"] == b["manifest"] == prior["manifest"]
assert all(len(r["rows"]) == 40 for r in [prior, a, b])
same = 0
for old, left, right in zip(prior["rows"], a["rows"], b["rows"]):
    for key in ("index", "width", "name", "pm"):
        assert old[key] == left[key] == right[key]
    same += old["web"]["hash"] == left["web"]["hash"]
print("Unchanged Authentic RGB hashes vs previous music study", same, "/ 40")
for width in (1920, 3840):
    x, y = [[r for r in d["rows"] if r["width"] == width] for d in (a, b)]
    assert [r["index"] for r in x] == list(range(20))
    for label, rows, key in [("projectM", x, "pm"), ("Authentic", x, "web"), ("Enhanced", y, "web")]:
        times = [row[key]["p95"] for row in rows]
        late = [i+1 for i,t in enumerate(times) if t > 1000/60]
        print(width, label, "p95 median/max", median(times), max(times),
              "late chapters", late, "over-budget steps", sum(r[key]["over"] for r in rows),
              "dark", sum(r[key]["dark"] for r in rows), "frozen", sum(r[key]["frozen"] for r in rows))
    for mode in modes:
        file = root / mode / f"live-{width}.json"
        if file.exists():
            ms = read(file)["ms"]
            print(width, mode, "intervals", len(ms), "fps", round(len(ms)*1000/sum(ms), 2),
                  ">=25 ms", sum(t >= 25 for t in ms), "max", max(ms))
    print("Chapter, p95, mean brightness, motion, horizontal edge, dark samples, frozen pairs (Authentic/Enhanced)")
    for l, r in zip(x, y):
        print(l["index"]+1, *["/".join(f'{row["web"][k]:.2f}' for row in (l,r))
              for k in ("p95","brightness","motion","edge","dark","frozen")], l["name"].split("/")[-1])
