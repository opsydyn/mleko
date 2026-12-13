"""Generate native and TypeScript meshes for three independent transform holdouts."""

import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys

DIRECTORY = Path(__file__).resolve().parent
FRAMES = (19, 23, 33)
LAYOUTS = (("landscape", 640, 400), ("portrait", 400, 640))


def fixtures(out):
    evidence = json.loads((DIRECTORY / "integration-review.json").read_text())
    affine = evidence["rotatedAffinePreset"]
    orientation = evidence["orientationPreset"]
    sources = {
        "affine": affine,
        "per-pixel": affine + evidence["perPixelSuffix"],
        "write-rad": affine + evidence["radiusWriteSuffix"],
        "orientation": orientation,
        "bad-shader": orientation.replace("float3(uv_orig.x,uv_orig.y,0)", "float2(uv_orig.x,uv_orig.y)"),
    }
    out.mkdir(parents=True, exist_ok=True)
    for name, text in sources.items():
        (out / f"{name}.milk").write_text(text)


def captures(out, executable, checkouts):
    for case in ("affine", "per-pixel", "write-rad"):
        preset = out / f"{case}.milk"
        for layout, w, h in LAYOUTS:
            dest = out / f"{case}-{layout}"
            dest.mkdir()
            cmd = [executable, preset, dest] + (["--portrait"] if layout == "portrait" else [])
            env = {**os.environ, "MLEKO_TRACE": str(dest / "signals.f32"), "MLEKO_VERTEX_OUTPUTS": str(dest)}
            with (dest / "log.txt").open("w") as log:
                subprocess.run(cmd, env=env, stdout=log, stderr=log, check=True)
            for name, checkout in zip(("prior", "shipping"), checkouts, strict=True):
                export = checkout / "verification/classic/tiling-frame-39/export-mesh.ts"
                subprocess.run(["bun", export, preset, dest / f"{name}.json", str(w), str(h)], check=True)


def summarize(out):
    rows = []
    for case in ("affine", "per-pixel", "write-rad"):
        source_hash = hashlib.sha256((out / f"{case}.milk").read_bytes()).hexdigest()
        for layout, w, h in LAYOUTS:
            dest = out / f"{case}-{layout}"
            reference_hash = hashlib.sha256()
            errors = {"prior": [], "shipping": []}
            cpus = {name: json.loads((dest / f"{name}.json").read_text()) for name in errors}
            for frame in FRAMES:
                raw = (dest / f"{frame}-triangle-output.f32").read_bytes()
                reference_hash.update(raw)
                grid = {}
                for x, y, _, clip_w, u, v, _, _ in struct.iter_unpack("<8f", raw):
                    index = 33 * round((1 - y) * 12) + round((1 + x) * 16)
                    if clip_w != 1 or index in grid and grid[index] != (u, v):
                        raise ValueError("Inconsistent native vertex")
                    grid[index] = (u, v)
                if len(grid) != 825:
                    raise ValueError("Incomplete native grid")
                for name, cpu in cpus.items():
                    values = cpu[str(frame)]
                    if len(values) != 1650:
                        raise ValueError("Incomplete Mleko grid")
                    errors[name].extend(
                        abs(values[2*i+axis] - grid[i][axis]) * extent
                        for i in range(825) for axis, extent in enumerate((w, h))
                    )
            results = []
            for name, deltas in errors.items():
                ordered = sorted(deltas)
                results.append({
                    "renderer": name, "axisSamples": len(deltas), "exact": deltas.count(0),
                    "meanTexels": sum(deltas) / len(deltas), "p99Texels": ordered[int(0.99 * (len(deltas)-1))],
                    "maxTexels": max(deltas),
                })
            rows.append({"preset": case, "size": [w, h], "presetSha256": source_hash,
                         "nativeVertexStreamsSha256": reference_hash.hexdigest(), "results": results})
    return rows


if __name__ == "__main__":
    out = Path(sys.argv[1]).resolve()
    fixtures(out)
    if len(sys.argv) == 5:
        captures(out, Path(sys.argv[2]), [Path(arg) for arg in sys.argv[3:]])
    print(json.dumps(summarize(out), indent=2))
