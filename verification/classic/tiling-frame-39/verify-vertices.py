"""Compare an exported Mleko grid and a source-based reduced CPU model with native GPU outputs."""

import json
import math
from pathlib import Path
import struct
import sys

SITES = {19: (583, 156), 23: (74, 156), 33: (56, 201)}


def f32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


def native_grid(outputs):
    grid = {}
    for vertex in outputs:
        clip_x, clip_y, _, clip_w, u, v, _, _ = vertex
        key = round((clip_x + 1) * 16), round((1 - clip_y) * 12)
        if clip_w != 1 or key in grid and grid[key] != (u, v):
            raise ValueError("Inconsistent native triangle vertices")
        grid[key] = (u, v)
    if len(grid) != 33 * 25:
        raise ValueError("Incomplete native mesh")
    return grid


def triangle_at(outputs, site):
    px = 2 * (site[0] + 0.5) / 640 - 1
    py = 1 - 2 * (site[1] + 0.5) / 400
    for i in range(0, len(outputs), 3):
        a, b, c = outputs[i:i + 3]
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        wa = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den
        wb = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den
        if min(wa, wb, 1 - wa - wb) > 0:
            return [(round((v[0] + 1) * 16), round((1 - v[1]) * 12)) for v in (a, b, c)]
    raise ValueError(f"No interior triangle for {site}")


def reduced(params, uniforms):
    x, y, _, _, zoom, exponent, rotation, warp, cx, cy, dx, dy, sx, sy = params
    if (exponent, rotation, cx, cy, dx, dy, sy) != (1, 0, 0.5, 0.5, 0, 0, 1):
        raise ValueError("This reduction applies only to the original's centered, unrotated mesh")
    t, scale, a, b, c, d = uniforms
    inv_zoom = f32(1 / zoom)
    base_x = f32(f32(x * 0.5 * inv_zoom) * f32(1 / sx))
    base_y = f32(f32(y * 0.5 * inv_zoom) * f32(400 / 640))
    gain = f32(warp * f32(0.0035))
    wave_x = math.sin(t * 0.333 + scale * (x * a - y * d)) + math.cos(t * 0.753 - scale * (x * b - y * c))
    wave_y = math.cos(t * 0.375 - scale * (x * c + y * b)) + math.sin(t * 0.825 + scale * (x * a + y * d))
    return (
        f32(f32(base_x + gain * wave_x) + f32(0.5 + 0.5 / 640)),
        f32(f32(base_y + gain * wave_y) * f32(640 / 400) + f32(0.5 + 0.5 / 400)),
    )


def texel_pair(path, site):
    return struct.unpack_from("<ff", path.read_bytes(), 8 * (640 * site[1] + site[0]))


def summarize(native, probes, mleko):
    result = []
    for frame, (x, y) in SITES.items():
        mesh = probes / "mesh"
        outputs = list(struct.iter_unpack("<8f", (mesh / f"{frame}-triangle-output.f32").read_bytes()))
        inputs = list(struct.iter_unpack("<14f", (mesh / f"{frame}-mesh.f32").read_bytes()))
        uniforms = struct.unpack("<6f", (mesh / f"{frame}-uniforms.f32").read_bytes())
        actual = native_grid(outputs)
        triangle = triangle_at(outputs, (x, y))
        matches = {"mleko": [0, 0], "reduced": [0, 0]}
        corners = []
        for (gx, gy), uv in actual.items():
            i = 33 * gy + gx
            current = mleko[str(frame)][2 * i : 2 * i + 2]
            model = reduced(inputs[i], uniforms)
            for name, candidate in (("mleko", current), ("reduced", model)):
                for axis in (0, 1):
                    matches[name][axis] += candidate[axis] == uv[axis]
            if (gx, gy) in triangle:
                corners.append({"grid": [gx, gy], "native": uv, "mleko": current, "reduced": model})
        coords = {k: texel_pair(probes / k / f"{frame}.rg32f", (x, y)) for k in ("mesh", "sample", "colors")}
        sample_x = coords["sample"][0] * 640 - 0.5
        sample_y = coords["sample"][1] * 400 - 0.5
        sx, sy = math.floor(sample_x), math.floor(sample_y)
        feedback = (native / f"{frame}-feedback.rgba").read_bytes()
        neighbors = [[feedback[4 * ((sy + j) * 640 + sx + i)] for i in range(2)] for j in range(2)]
        warp = (native / f"{frame}-warp.rgba").read_bytes()
        result.append({
            "frame": frame, "pixel": [x, y], "exactOf825PerAxis": matches,
            "triangle": corners, "meshUv": coords["mesh"], "primaryUv": coords["sample"],
            "footprintTopLeft": [sx, sy], "redFootprint": neighbors,
            "filteredRedTimes255": coords["colors"][0] * 255,
            "preStoreRedTimes255": coords["colors"][1] * 255,
            "storedRed": warp[4 * (640 * y + x)],
        })
    return result


if __name__ == "__main__":
    native, captures, browser = map(Path, sys.argv[1:])
    print(json.dumps(summarize(native, captures, json.loads(browser.read_text())), indent=2))
