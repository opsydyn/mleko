"""Compare RGBA32F warp vertex UVs against unmodified OpenGL transform feedback."""
import hashlib
import json
from pathlib import Path
import struct
import sys

holdouts, classic = map(Path, sys.argv[1:])
prior = json.loads((classic / "tiling-frame-39/integration-review.json").read_text())
cases = ["original", *(f"{case}-{layout}" for case in ("affine", "per-pixel", "write-rad")
                      for layout in ("landscape", "portrait"))]
rows = []
for case in sorted(cases):
    directory = holdouts / case
    frames = json.loads((directory / "grid.json").read_text())
    original = case == "original"
    expected = [19, 23, 33, 50, 96] if original else [19, 23, 33]
    if [row["frame"] for row in frames] != expected:
        raise ValueError(f"Missing frames for {case}")
    reference = holdouts.parent / "full-vertices" if original else directory
    width, height = (400, 640) if case.endswith("portrait") else (640, 400)
    exact_per_frame = {}
    deltas = []
    digest = hashlib.sha256()
    for row in frames:
        frame, values = row["frame"], row["values"]
        raw = (reference / f"{frame}-triangle-output.f32").read_bytes()
        grid = {}
        for x, y, _, clip_w, u, v, _, _ in struct.iter_unpack("<8f", raw):
            index = 33 * round((1 - y) * 12) + round((1 + x) * 16)
            if clip_w != 1 or index in grid and grid[index] != (u, v):
                raise ValueError(f"Inconsistent native vertex for {case}, frame {frame}")
            grid[index] = (u, v)
        if len(grid) != 825 or len(values) != 1650:
            raise ValueError(f"Incomplete grid for {case}, frame {frame}")
        errors = [
            abs(values[2 * i + axis] - grid[i][axis]) * size
            for i in range(825) for axis, size in enumerate((width, height))
        ]
        exact_per_frame[frame] = errors.count(0)
        deltas.extend(errors)
        digest.update(raw)
    if not original:
        fixture = case.rsplit("-", 1)[0]
        previous = next(item for item in prior["transforms"] if item["preset"] == fixture and item["size"] == [width, height])
        if digest.hexdigest() != previous["nativeVertexStreamsSha256"]:
            raise ValueError(f"Native stream changed from the previous reference for {case}")
    rows.append({
        "case": case, "exact": deltas.count(0), "samples": len(deltas),
        "exactPerFrame": exact_per_frame, "meanTexels": sum(deltas) / len(deltas),
        "p99Texels": sorted(deltas)[int(.99 * (len(deltas) - 1))],
        "maxTexels": max(deltas), "nativeSha256": digest.hexdigest(),
    })
print(json.dumps(rows, indent=2))
