"""Classify each native draw with independent horizontal and vertical hardware controls."""
import csv
import hashlib
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
digest = hashlib.sha256()
rows = []
for j,s in enumerate(json.loads((root/"fixtures.json").read_text())):
    rgba = (root/"native"/f"sheet-{j}.rgba").read_bytes()
    assert len(rgba)==4096
    digest.update(rgba)
    h,v,model = [(root/f"{m}-{j}.alpha").read_bytes() for m in ("horizontal","vertical","product0")]
    peaks = [max(abs(a-b) for a,b in zip(rgba[3::4],ref,strict=True)) for ref in (h,v)]
    axis, = [a for a,e in zip("HV",peaks) if e<=16]
    staged, = [a for a,tile in zip("HV",(h,v)) if model==tile]
    if s["offset"] == 0:
        assert axis=="HV"[s["side"]]
        if len(sys.argv)>2:
            # Prior switch sheets 2/3, tile at top-left framebuffer (64,320).
            previous = (Path(sys.argv[2])/f"sheet-{2+s['side']}.rgba").read_bytes()
            assert rgba == b"".join(previous[4*(y*640+64):4*(y*640+96)] for y in range(320,352))
    if s["inside"]:
        assert staged=="H"
    rows.append(dict(offset=s["offset"],side=s["side"],farY=s["rows"][0][1],farGrid=s["farGrid"],
                     inside=s["inside"],allFixed=s["allFixed"],native=axis,staged=staged,
                     horizontalPeak=peaks[0],verticalPeak=peaks[1]))
with (root/"observations.csv").open("w") as out:
    writer=csv.DictWriter(out,fieldnames=list(rows[0]),lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
(root/"hash.txt").write_text(digest.hexdigest()+"\n")
