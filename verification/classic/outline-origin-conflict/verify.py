"""Independently verify the slot-0 witness from archived binary inputs and RGBA tiles."""
import json
from pathlib import Path
import struct
import sys

archive, out = map(Path, sys.argv[1:])
cases = json.loads((archive/"predictions.json").read_bytes())
index, = [i for i,c in enumerate(cases) if (c["boundary"],c["slot"]) == (128,0)]
reference = next(r for r in json.loads((out/"ranges.json").read_bytes()) if (r["boundary"],r["slot"])==(128,0))
payload = (archive/"vertices.bin").read_bytes()
assert all((archive/f"origin-{dy}/vertices.bin").read_bytes() == payload for dy in (0,1))
scale = 16384
for dy in (0,1):
    samples = []
    cursor = 0
    for j in range(33):
        count, = struct.unpack_from("<I",payload,cursor)
        assert count == len(cases)
        row = struct.unpack_from("<4f",payload,cursor+4+index*16)
        cursor += 4+count*16
        raw = [(v*n+n+o)*256*scale for v,n,o in zip(row,(320,200,320,200),(0,dy,0,dy))]
        assert all(v.is_integer() for v in raw)
        x = int((1+row[0])*320)//32*32
        y = int((1-row[1])*200)//32*32-dy
        rgba = (archive/f"origin-{dy}/native/sheet-{j}.rgba").read_bytes()
        tile = bytes(rgba[4*((y+b)*640+x+a)+3] for b in range(32) for a in range(32))
        peaks = []
        for m in ("horizontal","vertical"):
            forced = (archive/f"{m}-{j}.alpha").read_bytes()[index*1024:(index+1)*1024]
            peaks.append(max(abs(a-b) for a,b in zip(tile,forced,strict=True)))
        horizontal, = [axis for axis,err in zip((True,False),peaks) if err<=16]
        samples.append((list(map(int,raw)),horizontal))
    assert cursor == len(payload)
    def errors(tick):
        missed = []
        for j, (coords, horizontal) in enumerate(samples):
            ax,ay,bx,by = ((q+tick)//scale for q in coords)
            if (abs(bx-ax)>=abs(by-ay)) != horizontal:
                missed.append(j-16)
        return missed
    passing = [t for t in range(scale) if not errors(t)]
    lo,hi = passing[0],passing[-1]+1
    assert passing == list(range(lo,hi))
    from fractions import Fraction
    assert [[str(Fraction(lo,scale)),str(Fraction(hi,scale))]] == reference[f"origin{dy}"]
    print(f"origin {dy}: [{lo}, {hi}) / {scale}; failing input offsets just outside: {errors(lo-1)}, {errors(hi)}")
