"""Measure native outline thresholds for sheet 521, tile 170 at 17 viewport origins."""
import csv
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys

root = Path(sys.argv[2]).resolve()
root.mkdir(parents=True, exist_ok=True)
classic = Path(__file__).resolve().parents[1]
cases = json.loads((classic / "outline-axis-transitions/scores.json").read_text())
vertices, = [c["vertices"] for c in cases["counterexamples"] if (c["sheet"], c["tile"]) == (521, 170)]
with (classic / "outline-endpoint-thresholds/brackets.csv").open() as f:
    prior = {r["component"]: r for r in csv.DictReader(f) if (r["sheet"], r["tile"]) == ("521", "170")}
samples = []
for k, component in [(1, "start-y"), (3, "end-y")]:
    hi = float(prior[component]["nativeHi"])
    assert hi < 0  # Negative float32 bit patterns decrease as the coordinate increases.
    bits, = struct.unpack("<I", struct.pack("<f", hi))
    for delta in range(-8, 9):
        row = vertices.copy()
        row[k], = struct.unpack("<f", struct.pack("<I", bits - delta))
        samples.append((component, delta, row[k], row))

if sys.argv[1] == "prepare":
    (root / "fixtures.json").write_text(json.dumps([{"rows": [r]} for _, _, _, r in samples]))
    with (root / "vertices.bin").open("wb") as f:
        for _, _, _, row in samples:
            f.write(struct.pack("<I4f", 1, *row))
    sys.exit()

assert sys.argv[1] == "measure"
controls = [[(root / f"{m}-{j}.alpha").read_bytes() for m in ("horizontal", "vertical")]
            for j in range(len(samples))]
x = int((1 + vertices[0]) * 320) // 32 * 32
y = int((1 - vertices[1]) * 200) // 32 * 32
thresholds = []
digests = []
worst = 0
for dy in range(-8, 9):
    digest = hashlib.sha256()
    groups = {"start-y": [], "end-y": []}
    subprocess.run(["sh", "verification/classic/outline-endpoint-thresholds/native.sh", str(root)],
                   env=dict(os.environ, OUTLINE_ORIGIN=f"0,{dy}"), check=True)
    for j, (component, delta, value, _) in enumerate(samples):
        rgba = (root / "native" / f"sheet-{j}.rgba").read_bytes()
        assert len(rgba) == 640 * 400 * 4
        digest.update(rgba)
        tile = b"".join(rgba[4*((y-dy+i)*640+x)+3:4*((y-dy+i)*640+x+32):4] for i in range(32))
        peaks = [max(abs(a-b) for a,b in zip(tile, ref, strict=True)) for ref in controls[j]]
        axis, = [axis for axis, peak in zip("HV", peaks) if peak <= 16]
        worst = max(worst, min(peaks))
        groups[component].append((delta, value, axis, *peaks))
    digests.append(f"{dy} {digest.hexdigest()}")
    for name, rows in groups.items():
        (lo, hi), = [(a,b) for a,b in zip(rows, rows[1:]) if a[2] != b[2]]
        assert (lo[2], hi[2]) == (prior[name]["nativeBefore"], prior[name]["nativeAfter"])
        assert dy != 0 or (hi[0] == 0 and lo[1] == float(prior[name]["nativeLo"]))
        thresholds.append((dy, name, lo[1], hi[1], hi[0], lo[2], hi[2], *lo[3:], *hi[3:]))
with (root / "thresholds.csv").open("w") as f:
    writer = csv.writer(f, lineterminator="\n")
    writer.writerow(["dy","component","lo","hi","hiOffsetUlp","left","right",
                     "loHorizontalPeak","loVerticalPeak","hiHorizontalPeak","hiVerticalPeak"])
    writer.writerows(thresholds)
(root / "hashes.txt").write_text("\n".join(digests) + "\n")
print("Worst compatible alpha error over all sampled placements:", worst)
