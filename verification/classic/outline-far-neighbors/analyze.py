"""Bracket each axis change and test every phase of one uniform endpoint quantizer."""
import csv
import json
import math
from pathlib import Path
import runpy
import sys

root = Path(sys.argv[1])
classic = Path(__file__).resolve().parents[1]
models = runpy.run_path(str(classic/"outline-operation-order/compare.py"))["formulas"]
sheets = json.loads((root/"fixtures.json").read_text())
with (root/"observations.csv").open() as f:
    samples = list(csv.DictReader(f))
with (classic/"outline-far-cell/observations.csv").open() as f:
    previous = list(csv.DictReader(f))
assert [r for r in samples if -165 <= int(r["offset"]) <= 163] == previous
vertices = [s["rows"][0] for s in sheets]
native = [r["native"] for r in samples]
def axis(g):
    return "H" if abs(g[2]-g[0]) >= abs(g[3]-g[1]) else "V"

def switches(labels):
    result = []
    for side in (0,1):
        seq = labels[side::2]
        offsets = [int(r["offset"]) for r in samples[side::2]]
        result.append([offset for a,b,offset in zip(seq,seq[1:],offsets[1:]) if a != b])
    return result

spans = (320,200,320,200)
comparisons = {}
for name, window in models.items():
    labels = [axis([math.floor(window(v,n,0)*256+.5) for v,n in zip(row,spans)]) for row in vertices]
    comparisons[name] = dict(changes=switches(labels), matched=sum(a==b for a,b in zip(labels,native,strict=True)))
    if name == "product":
        assert labels == [r["staged"] for r in samples]

# Q(v) = floor(window(v)*256 + phase); all axes share the phase.
# Only the fractional phase matters: integer shifts cancel in endpoint differences.
raw = [[(v*n+n)*256 for v,n in zip(row,spans)] for row in vertices]
cuts = sorted({0.,1.,*(math.ceil(q)-q for row in raw for q in row)})
best = len(samples)
passing = []
for lo,hi in zip(cuts,cuts[1:]):
    # All breakpoints are exact dyadic rationals on these fixtures. floor includes the lower edge.
    errors = sum(axis([math.floor(q+lo) for q in row]) != label for row,label in zip(raw,native,strict=True))
    best = min(errors,best)
    if errors == 0:
        if passing and passing[-1][1] == lo:
            passing[-1][1] = hi
        else:
            passing.append([lo,hi])
result = dict(nativeChanges=switches(native),draws=len(samples),models=comparisons,
              phaseIntervalsChecked=len(cuts)-1,minPhaseErrors=best,passingPhases=passing)
(root/"analysis.json").write_text(json.dumps(result,indent=2)+"\n")

# Check the local fit on the previously measured corpus without extending its phase interval.
step = runpy.run_path(str(classic/"outline-blind-y/predict.py"))["step"]
cases = {(c["boundary"],c["slot"]): c for c in json.loads((classic/"outline-blind-y/predictions.json").read_text())}
with (classic/"outline-blind-y/observations.csv").open() as f:
    archived = list(csv.DictReader(f))
checks = []
for r in archived:
    key = (int(r["boundary"]),int(r["slot"]))
    c = cases[key]
    point = c["vertices"].copy()
    k = c["moving"]
    point[k] = step(point[k],int(r["inputOffset"]))
    dy = int(r["dy"])
    coords = [(v*n+n+o)*256 for v,n,o in zip(point,spans,(0,dy,0,dy))]
    checks.append((key,coords,r["axis"]))
transfer = []
for lo,hi in passing:
    inner = sorted({lo,hi,*(math.ceil(q)-q for _,coords,_ in checks for q in coords
                           if lo < math.ceil(q)-q < hi)})
    for start,end in zip(inner,inner[1:]):
        failed = [key for key,coords,label in checks if axis([math.floor(q+start) for q in coords]) != label]
        transfer.append(dict(lo=start,hi=end,errors=len(failed),bothAbsolute=len(cases)-len(set(failed)),
                             otherSegmentsBoth=17-len(set(failed)-{(64,2)})))
(root/"transfer.json").write_text(json.dumps(transfer,indent=2)+"\n")
