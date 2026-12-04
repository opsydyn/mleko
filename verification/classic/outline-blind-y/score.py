"""Classify a native tile only when precisely one hardware axis is in tolerance."""
import csv
import hashlib
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
cases = json.loads((root/"predictions.json").read_text())
assert (root/"predictions.json").read_bytes() == Path(__file__).with_name("predictions.json").read_bytes()
observations = []
hashes = []
switches = {}
for dy in (0,1):
    digest = hashlib.sha256()
    series = [[] for case in cases]
    for j in range(33):
        rgba = (root/f"origin-{dy}/native/sheet-{j}.rgba").read_bytes()
        assert len(rgba) == 640*400*4
        digest.update(rgba)
        controls = [(root/f"{m}-{j}.alpha").read_bytes() for m in ("horizontal", "vertical")]
        for i, case in enumerate(cases):
            ax, ay = case["vertices"][:2]
            x = int((1+ax)*320)//32*32
            y = int((1-ay)*200)//32*32-dy
            tile = b"".join(rgba[4*((y+k)*640+x)+3:4*((y+k)*640+x+32):4] for k in range(32))
            peaks = [max(abs(a-b) for a,b in zip(tile, c[1024*i:1024*(i+1)], strict=True))
                     for c in controls]
            axis = "".join(a for a,p in zip("HV",peaks) if p <= 16) or "neither"
            observations.append((case["boundary"],case["slot"],dy,j-16,*peaks,axis))
            series[i].append(axis)
    for i, axes in enumerate(series):
        switch = next((k for k in range(1,33) if axes == ["H"]*k + ["V"]*(33-k)), None)
        switches[i,dy] = None if switch is None else switch-16
    hashes.append(f"{dy} {digest.hexdigest()}")
rows = []
for i,c in enumerate(cases):
    lo,hi = switches[i,0], switches[i,1]
    shift = None if lo is None or hi is None else hi-lo
    rows.append((c["boundary"],c["slot"],*c["predictedHi"],lo,hi,c["predictedShift"],shift,
                 "unresolved" if shift is None else "match" if shift == c["predictedShift"] else "miss"))
for name,header,data in [
    ("scores", ["boundary","slot","pred0","pred1","native0","native1","predShift","nativeShift","result"],rows),
    ("observations", ["boundary","slot","dy","inputOffset","horizontalPeak","verticalPeak","axis"],observations)
]:
    with (root/f"{name}.csv").open("w") as f:
        w = csv.writer(f,lineterminator="\n")
        w.writerow(header)
        w.writerows(data)
(root/"hashes.txt").write_text("\n".join(hashes)+"\n")
