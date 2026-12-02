"""Summarize native RGBA32F line alpha and compare it with pixel-center distance."""
import json
import math
from pathlib import Path
import sys


def samples(path):
    for line in Path(path).read_text().splitlines():
        if not line.startswith("probe,"):
            continue
        _, draw, x, y, *values = line.split(",")
        r, _, _, alpha, *vertices = map(float, values)
        yield int(draw), int(x), int(y), alpha if r else 0.0, list(zip(vertices[::2], vertices[1::2]))


def distance_coverage(x, y, vertices):
    # Orthogonal projection flips native shape Y. Image coordinates begin at the top left.
    pixels = [((vx + 1) * 320, (vy + 1) * 200) for vx, vy in vertices]
    distances = []
    for (ax, ay), (bx, by) in zip(pixels, pixels[1:] + pixels[:1]):
        dx, dy = bx - ax, by - ay
        u = max(0, min(1, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / (dx * dx + dy * dy)))
        distances.append(math.hypot(x + .5 - ax - u * dx, y + .5 - ay - u * dy))
    return max(0, 1 - min(distances))


original, *sweeps = sys.argv[1:]
rows = [
    {"frame": f, "x": x, "y": y, "nativeAlpha": alpha, "endpointCoverage": distance_coverage(x, y, vertices)}
    for f, x, y, alpha, vertices in samples(original)
]
assert [(r["frame"], r["x"], r["y"]) for r in rows] == [
    (52, 556, 4), (57, 564, 12), (57, 565, 12), (57, 566, 12), (58, 584, 13), (58, 585, 13),
]
fractions = [.05, .25, .50, .75, .95]
assert len(sweeps) == len(fractions)
summaries = []
for fraction, path in zip(fractions, sweeps):
    data = list(samples(path))
    assert len(data) == 1024 and len({(d, x, y) for d, x, y, _, _ in data}) == 1024
    errors = [255 * (distance_coverage(x, y, vertices) - alpha) for _, x, y, alpha, vertices in data]
    summaries.append({"fractionOfSubpixelStep": fraction, "samples": len(errors),
                      "minSignedErrorInLevels": min(errors), "maxSignedErrorInLevels": max(errors),
                      "meanSignedErrorInLevels": sum(errors) / len(errors)})
print(json.dumps({"format": "RGBA32F", "blendEnabled": False, "original": rows, "phaseSweeps": summaries}, indent=2))
