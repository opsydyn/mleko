"""Extend the original sweep through both adjacent cells, including exterior controls."""
import json
from pathlib import Path
import runpy
import struct
import sys

root = Path(sys.argv[1])
prior = Path(__file__).resolve().parents[1] / "outline-far-cell/fixtures.py"
study = runpy.run_path(str(prior))
row_at, grid = study["row_at"], study["grid"]

def far_cell(offset):
    return grid("product", row_at(0, offset))[1]

mid = far_cell(0)
lo, hi = study["lo"], study["hi"]
while far_cell(lo-1) == mid-1:
    lo -= 1
while far_cell(hi+1) == mid+1:
    hi += 1
assert (far_cell(lo-1), far_cell(hi+1)) == (mid-2, mid+2)
sheets = []
with (root/"vertices.bin").open("wb") as out:
    for offset in range(lo-1, hi+2):
        for side in (0,1):
            row = row_at(side,offset)
            assert (int((1+row[0])*320)//32, int((1-row[1])*200)//32) == (2,10)
            fixed = {m for m in study["models"] if grid(m,row) == study["baseline"][side][m]}
            sheets.append(dict(offset=offset,side=side,rows=[row],farGrid=far_cell(offset),
                               inside=far_cell(offset)==mid,allFixed=len(fixed)==len(study["models"])))
            out.write(struct.pack("<I4f",1,*row))
(root/"fixtures.json").write_text(json.dumps(sheets))
print("Three complete cells:",lo,hi,"including outer controls:",len(sheets),"draws")
