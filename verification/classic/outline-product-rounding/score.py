"""Compare the staged float32 decision, hardware alpha tiles and retained native thresholds."""
import csv
import json
import math
from pathlib import Path
import struct
import sys

root = Path(sys.argv[1])
reference = Path(__file__).resolve().parents[1] / "outline-blind-y"
assert (root / "predictions.json").read_bytes() == (reference / "predictions.json").read_bytes()
cases = json.loads((reference / "predictions.json").read_text())
sheets = json.loads((root / "fixtures.json").read_text())
assert len(cases) == 18 and len(sheets) == 33

def f32(x):
    return struct.unpack("<f", struct.pack("<f", x))[0]

def grid(value, half_size, origin):
    product = f32(value * half_size)
    window = f32(product + (half_size + origin))
    return math.floor(window * 256 + .5)

series = {(i, dy): [] for i in range(len(cases)) for dy in (0, 1)}
for j, sheet in enumerate(sheets):
    images = {m: (root / f"{m}-{j}.alpha").read_bytes()
              for m in ("horizontal", "vertical", "product0", "product1")}
    for i, row in enumerate(sheet["rows"]):
        tile = slice(i*1024, (i+1)*1024)
        horizontal, vertical = (images[m][tile] for m in ("horizontal", "vertical"))
        assert len(horizontal) == len(vertical) == 1024 and horizontal != vertical
        for dy in (0, 1):
            ax, ay, bx, by = [grid(v, n, o) for v, n, o in zip(row, (320,200,320,200), (0,dy,0,dy))]
            h = abs(bx-ax) >= abs(by-ay)
            assert images[f"product{dy}"][tile] == (horizontal if h else vertical)
            series[i, dy].append("H" if h else "V")

with (reference / "scores.csv").open() as f:
    prior = list(csv.DictReader(f))
with (root / "comparison.csv").open("w") as f:
    writer = csv.writer(f, lineterminator="\n")
    writer.writerow(["boundary","slot","native0","native1","finalOnly0","finalOnly1",
                     "product0","product1","nativeShift","finalOnlyShift","productShift"])
    for i, (c, r) in enumerate(zip(cases, prior, strict=True)):
        assert (c["boundary"], c["slot"]) == (int(r["boundary"]), int(r["slot"]))
        switches = []
        for dy in (0,1):
            axes = series[i, dy]
            first = axes.index("V")
            assert first > 0 and axes == ["H"]*first + ["V"]*(33-first)
            switches.append(first-16)
        writer.writerow([c["boundary"], c["slot"], r["native0"], r["native1"],
                         *c["predictedHi"], *switches, r["nativeShift"],
                         c["predictedShift"], switches[1]-switches[0]])
