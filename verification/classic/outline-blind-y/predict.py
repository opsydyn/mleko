"""Freeze independent geometry and model predictions before native capture."""
import json
import math
from pathlib import Path
import struct
import sys

def f32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]

def step(value, count):
    bits, = struct.unpack("<I", struct.pack("<f", value))
    return struct.unpack("<f", struct.pack("<I", bits + (count if value > 0 else -count)))[0]

def axis(row, origin):
    # Model: full product and sum, one float32 round, then nearest 1/256 pixel.
    grid = [math.floor(f32(v*n + n + o)*256 + .5)
            for v,n,o in zip(row, (320,200,320,200), (0,origin,0,origin))]
    return "H" if abs(grid[2]-grid[0]) >= abs(grid[3]-grid[1]) else "V"

def freeze(boundary, slot, phase):
    length = 4 + slot
    x = 32*slot + 10.18 + slot*.013
    y = boundary - 1 + phase/256
    row = [f32(x/320-1), f32((y-length)/200-1),
           f32((x+length)/320-1), f32((y+.5/256)/200-1)]
    moving = 3
    if slot % 2:
        row = row[2:] + row[:2]
        moving = 1
    center = row[moving]
    predictions = []
    for origin in (0, 1):
        axes = []
        for offset in range(-16, 17):
            point = row.copy()
            point[moving] = step(center, offset)
            axes.append(axis(point, origin))
        assert axes[0] == "H" and axes[-1] == "V" and axes == sorted(axes)
        predictions.append(axes.index("V")-16)
    return dict(boundary=boundary, slot=slot, phase=phase, vertices=row, moving=moving,
                predictedHi=predictions, predictedShift=predictions[1]-predictions[0])

if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=True)
    cases = []
    for boundary in (64,128,256):
        for slot in range(6):
            # Use only model outputs to span available shift magnitudes.
            pool = [freeze(boundary, slot, phase) for phase in range(164+slot,221,6)]
            pool.sort(key=lambda c: (c["predictedShift"], c["phase"]))
            cases.append(pool[slot*(len(pool)-1)//5])
    (root/"predictions.json").write_text(json.dumps(cases, indent=2)+"\n")
    sheets = []
    with (root/"vertices.bin").open("wb") as f:
        for offset in range(-16,17):
            rows = []
            for case in cases:
                row = case["vertices"].copy()
                k = case["moving"]
                row[k] = step(row[k], offset)
                rows.append(row)
            sheets.append({"rows": rows})
            f.write(struct.pack("<I", len(rows)))
            for row in rows:
                f.write(struct.pack("<4f", *row))
    (root/"fixtures.json").write_text(json.dumps(sheets))
