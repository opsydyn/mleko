"""Print the paired timing and scene diagnostics from committed evidence."""
import json
from pathlib import Path
from statistics import median
import sys

here = Path(__file__).resolve().parent
root = Path(sys.argv[1]) if len(sys.argv)>1 else here
old = json.loads((here.parent/"mleko-blur/measurements.json").read_text())
new = json.loads((root/"measurements.json").read_text())
runs = [json.loads(line) for line in (root/"baseline.jsonl").read_text().splitlines()]
assert len(runs)==len(new["rows"])==len(old["rows"])==40
assert new["manifest"]==old["manifest"]
for a,b,r in zip(old["rows"],new["rows"],runs):
    for key in ("width","index"):
        assert a[key]==b[key]==r[key]
    assert a["name"]==b["name"] and a["pm"]==b["pm"]
    assert len(r["raw"])==150 and r["meta"]["fallback"] is False
for w in (1920,3840):
    selected = [(a["web"], b["web"],r) for a,b,r in zip(old["rows"],new["rows"],runs) if b["width"]==w]
    print(w,"matched RGB streams",sum(a["hash"]==b["hash"] for a,b,r in selected))
    print("chapter p95 | brightness | motion | edge | dark | identical pairs")
    for a,b,r in selected:
        print(r["index"]+1,round(sorted(r["raw"][30:])[113],2),b["p95"],
              *[f"{a[k]:.2f}/{b[k]:.2f}" for k in ("brightness","motion","edge","dark","frozen")])
    for label,rows,times in [
        ("before",[a for a,b,r in selected],[r["raw"][30:] for a,b,r in selected]),
        ("after",[b for a,b,r in selected],[b["raw"][30:] for a,b,r in selected])]:
        p95=[sorted(t)[113] for t in times]
        print(w,label,"median/max p95",round(median(p95),3),round(max(p95),3),
              "late steps",sum(t>1000/60 for case in times for t in case),
              "late chapters",[i+1 for i,t in enumerate(p95) if t>1000/60],
              "dark/frozen",sum(r["dark"] for r in rows),sum(r["frozen"] for r in rows))
for i in (8,17):
    f=root/f"live-{i}.json"
    if f.exists():
        ms=json.loads(f.read_text())["ms"]
        print("live",i+1,len(ms),"max",max(ms),"gaps",sum(t>=25 for t in ms))
