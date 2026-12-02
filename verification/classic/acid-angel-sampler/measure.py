"""Measure one pair of top-down 640 x 400 captures. All errors are in 8-bit RGB levels."""
from array import array
from hashlib import sha256
import json
import math
from pathlib import Path
import sys

native, browser, uv_path = map(Path, sys.argv[1:4])
width, height = 640, 400
count = width * height


def floats(path):
    data = array("f", path.read_bytes())
    if sys.byteorder != "little":
        data.byteswap()
    assert len(data) == count * 4
    return data


def summary(errors):
    return {"mean": sum(errors) / len(errors), "max": max(errors),
            "pixelsOver16": sum(max(errors[i:i+3]) > 16 for i in range(0,len(errors),3))}


source = (native / "input.rgba").read_bytes()
assert len(source) == count * 4 and source == (browser / "input.rgba").read_bytes()
uv = floats(uv_path)
samples = [floats(d / "fragment.f32") for d in (native, browser)]
stored = [(d / "stored.rgba").read_bytes() for d in (native, browser)]
assert all(len(v) == count * 4 for v in stored)
indices = range(count * 4)
rgb = [[255 * v[i] for i in indices if i % 4 != 3] for v in samples]
quantized = [[v[i] for i in indices if i % 4 != 3] for v in stored]
assert all(0 <= x <= 255 for values in rgb for x in values)
result = {"inputSHA256": sha256(source).hexdigest(),
          "sampleDifference": summary([abs(a-b) for a,b in zip(*rgb)]),
          "storedDifference": summary([abs(a-b) for a,b in zip(*quantized)]),
          "writeError": {label: summary([abs(a-b) for a,b in zip(values,raw)])
                         for label,values,raw in zip(("native","widmo"), rgb, quantized)}}
interior_failures = 0
edge_pixels = 0
for i in range(count):
    x, y = uv[4*i] * width - .5, uv[4*i+1] * height - .5
    edge = x < 0 or y < 0 or x >= width-1 or y >= height-1
    edge_pixels += int(edge)
    if not edge and any(abs(rgb[0][3*i+k]-rgb[1][3*i+k]) > 16 for k in range(3)):
        interior_failures += 1
result["pixelsWithEdgeFootprint"] = edge_pixels
result["interiorSampleFailures"] = interior_failures
for mode in ("repeat", "clamp"):
    expected = []
    for i in range(count):
        x, y = uv[4*i]*width-.5, uv[4*i+1]*height-.5
        x0, y0 = math.floor(x), math.floor(y)
        fx, fy = x-x0, y-y0
        xs, ys = (x0, x0+1), (y0, y0+1)
        if mode == "repeat":
            xs, ys = [v % width for v in xs], [v % height for v in ys]
        else:
            xs, ys = [min(width-1,max(0,v)) for v in xs], [min(height-1,max(0,v)) for v in ys]
        a,b,c,d = [4*(row*width+col) for row in ys for col in xs]
        for k in range(3):
            expected.append((1-fy)*((1-fx)*source[a+k]+fx*source[b+k]) +
                            fy*((1-fx)*source[c+k]+fx*source[d+k]))
    result[mode] = {label:summary([abs(a-b) for a,b in zip(values,expected)])
                    for label,values in zip(("native","widmo"), rgb)}
print(json.dumps(result,indent=2))
