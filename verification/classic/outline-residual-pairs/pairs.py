"""Select adjacent inputs on opposite sides of a common rounded viewport product."""
import csv
import json
from pathlib import Path
import struct
import sys

root = Path(sys.argv[1])
source = Path(__file__).resolve().parents[1]
cases = json.loads((source / "outline-blind-y/predictions.json").read_text())
with (source / "outline-product-rounding/comparison.csv").open() as f:
    scores = list(csv.DictReader(f))

def bits(value):
    return struct.unpack("<I", struct.pack("<f", value))[0]

def value(word):
    return struct.unpack("<f", struct.pack("<I", word))[0]

pairs = []
for case, score in zip(cases, scores, strict=True):
    origins = [dy for dy in (0, 1) if score[f"native{dy}"] != score[f"product{dy}"]]
    if not origins:
        continue
    switch, = {int(score[f"native{dy}"]) for dy in origins}
    moving = case["moving"]
    center = case["vertices"][moving]
    def pair_at(upper):
        inputs = [value(bits(center) + (i if center > 0 else -i)) for i in (upper-1, upper)]
        products = [v*200 for v in inputs]  # Exact dyadic products in binary64.
        shared = value(bits(products[0]))
        if bits(products[1]) != bits(shared) or not products[0] < shared < products[1]:
            return None
        points = []
        for v in inputs:
            row = case["vertices"].copy()
            row[moving] = v
            points.append(row)
        return dict(upper=upper, rows=points, productBits=f"{bits(shared):08x}",
                    rounded=shared, residuals=[p-shared for p in products])
    middle = pair_at(switch)
    assert middle is not None
    for label, direction in [("below", -1), ("switch", 0), ("above", 1)]:
        pair = middle if not direction else next(p for n in range(1, 16)
                if (p := pair_at(switch+n*direction)) and p["rounded"] != middle["rounded"])
        pairs.append(dict(boundary=case["boundary"], slot=case["slot"], group=label,
                          targetOrigins=origins, **pair))

sheets = [{"rows":[p["rows"][side] for p in pairs if p["group"] == group]}
          for group in ("below","switch","above") for side in (0,1)]
(root / "pairs.json").write_text(json.dumps(pairs, indent=2)+"\n")
(root / "fixtures.json").write_text(json.dumps(sheets))
with (root / "vertices.bin").open("wb") as f:
    for sheet in sheets:
        f.write(struct.pack("<I", len(sheet["rows"])))
        for row in sheet["rows"]:
            f.write(struct.pack("<4f", *row))
