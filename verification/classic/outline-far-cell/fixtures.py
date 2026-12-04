"""Enumerate the staged far-Y cell and audit each placement against all nine formulas."""
import json
import math
from pathlib import Path
import runpy
import struct
import sys

root = Path(sys.argv[1])
classic = Path(__file__).resolve().parents[1]
# Both prior study scripts accept this same scratch directory.
runpy.run_path(str(classic / "outline-residual-pairs/pairs.py"), run_name="__main__")
models = runpy.run_path(str(classic / "outline-operation-order/compare.py"))["formulas"]
pair, = [p for p in json.loads((root / "pairs.json").read_text())
         if (p["boundary"], p["slot"], p["group"]) == (64, 2, "switch")]
bases = pair["rows"]
assert bases[0][:3] == bases[1][:3] and bases[0][3] != bases[1][3]
def grid(name, row):
    return [math.floor(models[name](v, n, 0)*256+.5) for v,n in zip(row,(320,200,320,200))]

baseline = [{m: grid(m,row) for m in models} for row in bases]
center = bases[0][1]
assert center < 0
bits, = struct.unpack("<I",struct.pack("<f",center))
def row_at(side, offset):
    row = bases[side].copy()
    row[1], = struct.unpack("<f",struct.pack("<I",bits-offset))
    return row

def inside(offset):
    return grid("product",row_at(0,offset)) == baseline[0]["product"]

lo = hi = 0
while inside(lo-1):
    lo -= 1
while inside(hi+1):
    hi += 1

sheets = []
with (root / "vertices.bin").open("wb") as stream:
    for offset in range(lo-1,hi+2):
        for side in (0,1):
            row = row_at(side,offset)
            fixed = [m for m in models if grid(m,row) == baseline[side][m]]
            assert (int((1+row[0])*320)//32, int((1-row[1])*200)//32) == (2,10)
            sheets.append(dict(offset=offset,side=side,rows=[row],farGrid=grid("product",row)[1],
                               inside="product" in fixed,allFixed=len(fixed)==len(models)))
            stream.write(struct.pack("<I4f",1,*row))
(root/"fixtures.json").write_text(json.dumps(sheets))
print("Inclusive far-Y offsets in cell:",lo,hi,"; including controls:",len(sheets),"draws")
