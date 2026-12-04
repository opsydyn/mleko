"""Solve the complete half-open phase domain for every archived segment and origin."""
import csv
import json
from fractions import Fraction
from pathlib import Path
import runpy
import sys

reference = Path(__file__).resolve().parents[1] / "outline-blind-y"
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
cases = json.loads((reference / "predictions.json").read_text())
with (reference / "observations.csv").open() as f:
    observed = {(int(r["boundary"]), int(r["slot"]), int(r["dy"]), int(r["inputOffset"])): r
                for r in csv.DictReader(f)}
assert len(observed) == 1188
step = runpy.run_path(str(reference / "predict.py"))["step"]

def fits(coords, phase):
    ax, ay, bx, by = (int(q + phase) for q in coords)  # All window coordinates are positive.
    return "H" if abs(bx-ax) >= abs(by-ay) else "V"

def solve(coords, labels):
    cuts = sorted({Fraction(0), Fraction(1), *((-q) % 1 for row in coords for q in row)})
    passing = []
    for lo, hi in zip(cuts, cuts[1:]):
        if all(fits(row, lo) == label for row, label in zip(coords, labels, strict=True)):
            if passing and passing[-1][1] == lo:
                passing[-1][1] = hi
            else:
                passing.append([lo, hi])
    return passing

ranges, witnesses = [], []
for c in cases:
    key = (c["boundary"], c["slot"])
    phases, outcomes = [], []
    for dy in (0,1):
        coords, labels = [], []
        for offset in range(-16,17):
            row = c["vertices"].copy()
            k = c["moving"]
            row[k] = step(row[k], offset)
            coords.append([(Fraction(v)*n+n+o)*256 for v,n,o in zip(row,(320,200,320,200),(0,dy,0,dy))])
            labels.append(observed[*key,dy,offset]["axis"])
        phases.append(solve(coords, labels))
        outcomes.append(labels)
    common = [[max(a,c), min(b,d)] for a,b in phases[0] for c,d in phases[1] if max(a,c)<min(b,d)]
    ranges.append(dict(boundary=key[0],slot=key[1],origin0=phases[0],origin1=phases[1],common=common))
    for i,(a,b) in enumerate(zip(*outcomes,strict=True)):
        if a != b:
            offset = i-16
            records = [observed[*key,dy,offset] for dy in (0,1)]
            witnesses.append([*key,offset,a,b,*[r[z] for r in records for z in ("horizontalPeak","verticalPeak")]])
(out/"ranges.json").write_text(json.dumps(ranges, indent=2, default=str)+"\n")
with (out/"witnesses.csv").open("w") as f:
    w = csv.writer(f,lineterminator="\n")
    w.writerow(["boundary","slot","inputOffset","axis0","axis1","horizontalPeak0","verticalPeak0",
                "horizontalPeak1","verticalPeak1"])
    w.writerows(witnesses)
