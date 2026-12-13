"""Trace differing composite red texels through the measured repeat-linear warp history."""

import argparse
import json
import math
import struct
from pathlib import Path


def source_footprint(uv, width, height):
    x, y = (math.floor(value * extent - 0.5) for value, extent in zip(uv, (width, height)))
    return {(x + i) % width + width * ((y + j) % height) for i in range(2) for j in range(2)}


def trace(root, composite, target, width, height):
    pixels = {
        (row["x"], row["y"]): set(row["differingRedTexels"])
        for row in composite["outliers"]
    }
    previous = set(pixels)
    live = {}
    for frame in range(1, target):
        score = json.loads((root / "sweep" / f"sweep-{frame:03}.json").read_text())["score"]
        failed = {tuple(row[:2]) for row in score["failed"]}
        if failed - previous:
            raise ValueError(f"Frame {frame} introduced outliers outside its predecessor's set")
        restored = previous - failed
        if restored:
            live[frame] = set.union(*(pixels[point] for point in restored))
        previous = failed
    if previous or not live:
        raise ValueError("The history substitutions did not explain the target")
    chains = {onset: [] for onset in live}
    roots = {}
    for frame in range(target, min(live) - 1, -1):
        def raw(directory, name):
            return (root / directory / name).read_bytes()

        uv = raw("uv-history", f"{frame}.rg32f")
        native_warp = raw("native", f"{frame}-warp.rgba")
        mleko_warp = raw("browser-history", f"{frame}-warp.rgba")
        native_in = raw("native", f"{frame}-feedback.rgba")
        mleko_in = raw("browser-history", f"{frame - 1}-overlay.rgba")
        for onset, points in live.items():
            if frame < onset:
                continue
            parents = set()
            introduced = []
            for index in sorted(points):
                x, y = index % width, index // width
                if native_warp[4 * index] == mleko_warp[4 * index]:
                    introduced.append([x, y, "overlay"])
                    continue
                neighbors = source_footprint(struct.unpack_from("<ff", uv, 8 * index), width, height)
                differing = {i for i in neighbors if native_in[4 * i] != mleko_in[4 * i]}
                if not differing:
                    introduced.append([x, y, "warp"])
                parents.update(differing)
            if frame == onset:
                roots[onset] = {
                    "point": [[i % width, i // width] for i in sorted(points)],
                    "parents": [[i % width, i // width] for i in sorted(parents)],
                    "introduced": introduced,
                }
            chains[onset].append({"frame": frame, "live": len(points), "inDraw": introduced})
            live[onset] = parents
    return {"roots": roots, "chains": chains}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("captures", type=Path, help="Directory with sweep, native, browser-history and uv-history")
    parser.add_argument("footprints", type=Path)
    parser.add_argument("--frame", type=int, default=120)
    parser.add_argument("--width", type=int, default=640)
    parser.add_argument("--height", type=int, default=400)
    args = parser.parse_args()
    print(json.dumps(trace(args.captures, json.loads(args.footprints.read_text()), args.frame, args.width, args.height)))
