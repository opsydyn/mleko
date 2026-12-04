"""Coarse sweeps change only one projected float32 component per original."""
import json
from pathlib import Path
import struct
import sys

cases = json.loads((Path(__file__).resolve().parents[1] / "outline-axis-transitions/scores.json").read_text())["counterexamples"]
names = ["start-x", "start-y", "end-x", "end-y"]
def f32(x):
    return struct.unpack('<f',struct.pack('<f',x))[0]
def sheet(component,step,values):
    rows=[]
    for case,value in zip(cases,values,strict=True):
        row=case['vertices'].copy()
        row[component]=f32(value)
        rows.append(row)
    return dict(split="endpoint",axis=names[component],step=step,rows=rows)
def write(root,sheets):
    root.mkdir(parents=True,exist_ok=True)
    (root/"fixtures.json").write_text(json.dumps(sheets))
    with (root/"vertices.bin").open("wb") as file:
        for s in sheets:
            file.write(struct.pack("<I",len(cases)))
            for row in s['rows']:file.write(struct.pack("<4f",*row))
if __name__=="__main__":
    sheets=[]
    for k in range(4):
        for step in range(-24,25):
            values=[c['vertices'][k]+step/(2048*[320,200][k%2]) for c in cases]
            sheets.append(sheet(k,step,values))
    write(Path(sys.argv[1]),sheets)
