"""Freeze adjacent native boundaries, fresh placements, and a paired pixel-center experiment."""
import csv
import json
import math
import random
import struct
import sys
from pathlib import Path

parent = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
cases = json.loads((parent/"outline-axis-transitions/scores.json").read_text())["counterexamples"]
base = {(c["sheet"],c["tile"]):c["vertices"] for c in cases}
boundaries = list(csv.DictReader((parent/"outline-endpoint-thresholds/brackets.csv").open()))
f32 = lambda x: struct.unpack("<f", struct.pack("<f",x))[0]
def project(x,y):
    return [f32(x/320-1), f32(1-y/200)]
sheets=[]
for key in ["start-x","start-y","end-x","end-y"]:
    k=["start-x","start-y","end-x","end-y"].index(key)
    for side in ["nativeLo","nativeHi"]:
        rows=[]; labels=[]
        for b in boundaries:
            if b["component"]!=key: continue
            v=base[int(b["sheet"]),int(b["tile"])].copy()
            v[k]=float(b[side]);rows.append(v)
            labels.append([int(b["sheet"]),int(b["tile"]),b["nativeBefore" if side=="nativeLo" else "nativeAfter"]])
        sheets.append(dict(split="boundary",component=key,side=side,rows=rows,labels=labels))
rng=random.Random(431799)
for j in range(12):
    rows=[]
    for t in range(240):
        phase=lambda: rng.random() if j%2==0 else (rng.randrange(256)+.5+rng.uniform(-.02,.02))/256
        x=t%20*32+16+phase(); y=t//20*32+16+phase()
        angle=math.radians(rng.choice([45,135,225,315])+rng.choice([-1,1])*10**rng.uniform(-5.5,.1))
        length=rng.uniform(1.4,13.3)
        rows.append(project(x,y)+project(x+length*math.cos(angle),y+length*math.sin(angle)))
    sheets.append(dict(split="fresh",phase="uniform" if j%2==0 else "half-grid",rows=rows))
v=base[523,51]
ax,ay,bx,by=(320*(1+v[0]),200*(1-v[1]),320*(1+v[2]),200*(1-v[3]))
length=math.hypot(bx-ax,by-ay)
ux,uy=(bx-ax)/length,(by-ay)/length
# Keep the far endpoint fixed on each parallel line. Only the near cap moves.
for offset in [-.03,0,.03]:
    cx,cy=368.5-uy*offset,80.5+ux*offset
    for step in range(-8,9):
        distance=step/128
        row=project(cx+ux*distance,cy+uy*distance)+project(cx+length*ux,cy+length*uy)
        sheets.append(dict(split="pixel-center",offset=offset,distance=distance,rows=[row]))
for name,row in [("original",v),("reverse",v[2:]+v[:2]),("extended",project(ax-ux,ay-uy)+v[2:])]:
    sheets.append(dict(split="pixel-control",name=name,rows=[row]))
(out/'fixtures.json').write_text(json.dumps(sheets))
with (out/'vertices.bin').open('wb') as f:
    for s in sheets:
        f.write(struct.pack('<I',len(s['rows'])))
        for v in s['rows']: f.write(struct.pack('<4f',*v))
