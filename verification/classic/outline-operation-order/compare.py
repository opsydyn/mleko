"""Compare fixed viewport formulas with the retained native axis labels and thresholds."""
import csv
import json
import math
from pathlib import Path
import struct
import sys

classic = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1])
output.mkdir(parents=True, exist_ok=True)

def read_csv(path):
    with (classic / path).open() as f:
        return list(csv.DictReader(f))

def write_csv(name, rows):
    with (output / name).open("w") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)

def f(x):
    return struct.unpack("<f", struct.pack("<f", x))[0]

def step(x, count):
    bits, = struct.unpack("<I", struct.pack("<f", x))
    return struct.unpack("<f", struct.pack("<I", bits + (count if x > 0 else -count)))[0]

def product25(x):
    frac, exp = math.frexp(x)
    return math.ldexp(round(frac * 2**25), exp-25)

# f rounds to nearest float32, ties to even. The half-extent n and origin o are integers.
formulas = {
    "exact": lambda v,n,o: v*n + (n+o),
    "final": lambda v,n,o: f(v*n + (n+o)),
    "product": lambda v,n,o: f(f(v*n) + (n+o)),
    "lateOrigin": lambda v,n,o: f(f(v*n + n) + o),
    "productLateOrigin": lambda v,n,o: f(f(f(v*n) + n) + o),
    "translateClip": lambda v,n,o: f(f(v+1)*n + o),
    "translateClipLateOrigin": lambda v,n,o: f(f(f(v+1)*n) + o),
    "clipOriginFirst": lambda v,n,o: f(f(v + f(1 + o/n))*n),
    "product25": lambda v,n,o: f(product25(v*n) + (n+o)),
}

cases = json.loads((classic/"outline-blind-y/predictions.json").read_text())
prior = read_csv("outline-product-rounding/comparison.csv")
pair_labels = read_csv("outline-residual-pairs/results.csv")
native_labels = read_csv("outline-blind-y/observations.csv")
case_keys = [(c["boundary"], c["slot"]) for c in cases]
assert len(set(case_keys)) == len(cases) == len(prior) == 18
assert len(pair_labels) == 30 and sum(int(r["target"]) for r in pair_labels) == 7
summary, thresholds, pairs = [], [], []
for name, window in formulas.items():
    axes = {}
    pair_counts = [0, 0]
    exact_pairs = exact_positions = correct_shifts = 0
    for c,r,key in zip(cases,prior,case_keys,strict=True):
        assert key == (int(r["boundary"]),int(r["slot"]))
        switches = []
        for dy in (0,1):
            sequence = []
            for offset in range(-16,17):
                row = c["vertices"].copy()
                k = c["moving"]
                row[k] = step(row[k], offset)
                ax,ay,bx,by = [math.floor(window(v,n,o)*256+.5)
                               for v,n,o in zip(row,(320,200,320,200),(0,dy,0,dy))]
                axis = "H" if abs(bx-ax) >= abs(by-ay) else "V"
                axes[key,dy,offset] = axis
                sequence.append(axis)
            cut = next((i for i in range(1,33) if sequence == ["H"]*i+["V"]*(33-i)),None)
            switches.append(None if cut is None else cut-16)
        native = [int(r[f"native{dy}"]) for dy in (0,1)]
        if name in ("final","product"):
            prefix = "finalOnly" if name == "final" else "product"
            assert switches == [int(r[f"{prefix}{dy}"]) for dy in (0,1)]
        correct_shifts += None not in switches and switches[1]-switches[0] == native[1]-native[0]
        exact_pairs += switches == native
        exact_positions += sum(x == y for x,y in zip(switches,native))
        thresholds.append(dict(model=name,boundary=key[0],slot=key[1],native0=native[0],
                               native1=native[1],pred0=switches[0],pred1=switches[1]))
    for r in pair_labels:
        key = int(r["boundary"]),int(r["slot"])
        dy,upper,target = (int(r[k]) for k in ("originY","upperOffset","target"))
        predicted = "".join(axes[key,dy,i] for i in (upper-1,upper))
        observed = r["lowerAxis"]+r["upperAxis"]
        pair_counts[target] += predicted == observed
        pairs.append(dict(model=name,boundary=key[0],slot=key[1],origin=dy,group=r["group"],
                          target=target,observed=observed,predicted=predicted))
    matches = sum(axes[(int(r["boundary"]),int(r["slot"])),int(r["dy"]),int(r["inputOffset"])] == r["axis"]
                  for r in native_labels)
    assert len(axes) == len(native_labels) == 1188
    summary.append(dict(model=name,switches=pair_counts[1],controls=pair_counts[0],
                        positions=exact_positions,both=exact_pairs,shifts=correct_shifts,axes=matches))
write_csv("summary.csv",summary)
write_csv("thresholds.csv",thresholds)
write_csv("pairs.csv",pairs)
