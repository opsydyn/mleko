"""Replay the prior boundary vertices at integer GL viewport origins."""
import csv
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys

controls, scratch = map(Path, sys.argv[1:])
sheets = [s for s in json.loads((controls / "fixtures.json").read_text())
          if s["split"] == "boundary"]
assert len(sheets) == 8 and sum(len(s["rows"]) for s in sheets) == 64
scratch.mkdir(parents=True, exist_ok=True)
with (scratch / "vertices.bin").open("wb") as stream:
    for sheet in sheets:
        stream.write(struct.pack("<I", len(sheet["rows"])))
        for vertices in sheet["rows"]:
            stream.write(struct.pack("<4f", *vertices))

offsets = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (8, 0), (-8, 0),
           (0, 8), (0, -8), (8, 8), (-8, -8)]
baseline = {}
rows = []
hashes = []
for repeat in range(2):
    for dx, dy in offsets:
        subprocess.run(["sh", "verification/classic/outline-endpoint-thresholds/native.sh",
                        str(scratch)], env=dict(os.environ, OUTLINE_ORIGIN=f"{dx},{dy}"), check=True)
        digest = hashlib.sha256()
        for j, sheet in enumerate(sheets):
            rgba = (scratch / "native" / f"sheet-{j}.rgba").read_bytes()
            assert len(rgba) == 640 * 400 * 4
            digest.update(rgba)
            alpha = rgba[3::4]
            forced = [(controls / f"{mode}-{j}.alpha").read_bytes()
                      for mode in ["horizontal", "vertical"]]
            for i, vertices in enumerate(sheet["rows"]):
                x = int((1 + vertices[0]) * 320) // 32 * 32 + dx
                y = int((1 - vertices[1]) * 200) // 32 * 32 - dy
                tile = bytearray(1024)
                h, v = [b[1024*i:1024*(i+1)] for b in forced]
                for k in range(1024):
                    xx, yy = x + k % 32, y + k // 32
                    if 0 <= xx < 640 and 0 <= yy < 400:
                        tile[k] = alpha[yy * 640 + xx]
                    else:
                        assert h[k] == v[k] == baseline[j, i][k] == 0
                peaks = [max(abs(a-b) for a, b in zip(tile, ref, strict=True)) for ref in (h, v)]
                axis = "".join(a for a, peak in zip("HV", peaks) if peak <= 16) or "neither"
                source, index, expected = sheet["labels"][i]
                if dx == dy == 0:
                    assert axis == expected
                    baseline[j, i] = tile
                if repeat == 0:
                    peak = max(abs(a-b) for a, b in zip(tile, baseline[j, i], strict=True))
                    rows.append((dx, dy, source, index, sheet["component"], sheet["side"],
                                 expected, axis, *peaks, peak))
        if repeat == 0:
            hashes.append(digest.hexdigest())
        else:
            assert digest.hexdigest() == hashes[offsets.index((dx, dy))]
with (scratch / "observations.csv").open("w") as f:
    writer = csv.writer(f, lineterminator="\n")
    writer.writerow(["dx","dy","sheet","tile","component","side","baseline","axis",
                     "horizontalPeak","verticalPeak","alignedPeak"])
    writer.writerows(rows)
(scratch / "hashes.txt").write_text("".join(f"{dx},{dy} {h}\n" for (dx,dy),h in zip(offsets,hashes)))
