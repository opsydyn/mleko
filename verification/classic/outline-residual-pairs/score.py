"""Read the projectM alpha tiles and classify each against both measured axes."""
import csv
import hashlib
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
pairs = json.loads((root / "pairs.json").read_text())
results = []
digests = []
for dy in (0, 1):
    digest = hashlib.sha256()
    for group_index, group in enumerate(("below","switch","above")):
        batch = [p for p in pairs if p["group"] == group]
        sides = []
        for side in (0,1):
            sheet = group_index*2 + side
            rgba = (root / f"origin-{dy}/native/sheet-{sheet}.rgba").read_bytes()
            assert len(rgba) == 640*400*4
            digest.update(rgba)
            images = [(root / f"{m}-{sheet}.alpha").read_bytes()
                      for m in ("horizontal","vertical",f"product{dy}")]
            measurements = []
            for i,p in enumerate(batch):
                ax,ay = p["rows"][side][:2]
                x = int((1+ax)*320)//32*32
                y = int((1-ay)*200)//32*32-dy
                native = b"".join(rgba[4*((y+k)*640+x)+3:4*((y+k)*640+x+32):4] for k in range(32))
                h,v,staged = [image[i*1024:(i+1)*1024] for image in images]
                peaks = [max(abs(a-b) for a,b in zip(native,ref,strict=True)) for ref in (h,v)]
                axis, = [a for a,err in zip("HV",peaks) if err <= 16]
                staged_axis, = [a for a,ref in zip("HV",(h,v)) if ref == staged]
                measurements.append((axis,staged_axis,*peaks))
            sides.append(measurements)
        for p,(a,b) in zip(batch,zip(*sides,strict=True),strict=True):
            assert a[1] == b[1]
            results.append((p["boundary"],p["slot"],dy,group,
                            int(group=="switch" and dy in p["targetOrigins"]),p["upper"],
                            p["productBits"],*p["residuals"],a[0],b[0],a[1],*a[2:],*b[2:]))
    digests.append(f"{dy} {digest.hexdigest()}")
with (root/"results.csv").open("w") as f:
    writer = csv.writer(f,lineterminator="\n")
    writer.writerow(["boundary","slot","originY","group","target","upperOffset","productBits",
                     "lowerResidual","upperResidual","lowerAxis","upperAxis","stagedAxis",
                     "lowerHorizontalPeak","lowerVerticalPeak","upperHorizontalPeak","upperVerticalPeak"])
    writer.writerows(results)
(root/"hashes.txt").write_text("\n".join(digests)+"\n")
