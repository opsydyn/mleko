"""Compare unmodified native grid outputs with four inverse-zoom calculations at all 120 frames."""
import json
import math
from pathlib import Path
import runpy
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

here = Path(__file__).resolve().parent
model = runpy.run_path(str(here.parent / "tiling-frame-39/verify-vertices.py"))
f32 = model["f32"]
volume, executable = map(Path, sys.argv[1:])
capture = volume / "full-vertices"
frames = range(1, 121)
pinned = (19, 23, 33, 50, 96)
names = ("cpu", "metalReciprocal", "metalExp2", "metalPowr")
counts = {name: [0, 0] for name in names}
sites = {}
unique_best = 0
exp2_best = 0
offsets = {}

def bits(value):
    return struct.unpack("<I", struct.pack("<f", value))[0]

def from_bits(value):
    return struct.unpack("<f", struct.pack("<I", value))[0]
data = []
def floats(path, width):
    return list(struct.iter_unpack(f"<{width}f", path.read_bytes()))

for frame in frames:
    inputs = floats(capture / f"{frame}-mesh.f32", 14)
    z, e = inputs[0][4:6]
    if e != 1 or any(vertex[4:6] != (z, e) for vertex in inputs):
        raise ValueError("The single zoom value per frame requires the original's uniform zoom and unit exponent")
    data.extend((z, e, inputs[0][2]))
with TemporaryDirectory() as temp:
    path = Path(temp) / "input.f32"
    path.write_bytes(struct.pack(f"<{len(data)}f", *data))
    raw = subprocess.check_output([executable, path])
    metal = list(struct.iter_unpack("<3f", raw))
if len(metal) != len(frames):
    raise ValueError("Incomplete Metal output")
for frame in frames:
    inputs = floats(capture / f"{frame}-mesh.f32", 14)
    output = model["native_grid"](floats(capture / f"{frame}-triangle-output.f32", 8))
    t, scale, a, b, c, d = floats(capture / f"{frame}-uniforms.f32", 6)[0]
    zoom = inputs[0][4]
    inverse = (f32(1 / zoom), *metal[frame-1])
    cpu_bits = bits(inverse[0])
    neighbors = [from_bits(cpu_bits + offset) for offset in range(-2, 3)]
    exact = {candidate: [0, 0] for candidate in {*inverse, *neighbors}}
    for (i, j), native in output.items():
        x, y, _, _, _, _, rot, warp, cx, cy, dx, dy, sx, sy = inputs[33 * j + i]
        if (rot, cx, cy, dx, dy, sy) != (0, .5, .5, 0, 0, 1):
            raise ValueError("The reduced transform requires a centered unrotated mesh")
        gain = f32(warp * f32(.0035))
        wx = gain * (math.sin(t*.333 + scale*(x*a-y*d)) + math.cos(t*.753 - scale*(x*b-y*c)))
        wy = gain * (math.cos(t*.375 - scale*(x*c+y*b)) + math.sin(t*.825 + scale*(x*a+y*d)))
        for inv in exact:
            bx = f32(f32(x*.5*inv)*f32(1/sx))
            by = f32(f32(y*.5*inv)*f32(400/640))
            uv = f32(f32(bx + wx) + f32(.5+.5/640)), f32(f32(by + wy)*f32(640/400) + f32(.5+.5/400))
            for axis in range(2):
                exact[inv][axis] += uv[axis] == native[axis]
    maximum = max(sum(exact[inv]) for inv in neighbors)
    best = [inv for inv in neighbors if sum(exact[inv]) == maximum]
    unique_best += len(best) == 1
    exp2_best += inverse[2] in best
    if len(best) == 1:
        offset = str(bits(best[0]) - cpu_bits)
        offsets[offset] = offsets.get(offset, 0) + 1
    for name, inv in zip(names, inverse):
        for axis in range(2):
            counts[name][axis] += exact[inv][axis]
    if frame in pinned:
        sites[frame] = {"zoom": zoom, "inverse": dict(zip(names, inverse)), "axesExactOf825": {name: exact[inv] for name, inv in zip(names, inverse)}}
for frame in (1, 30, 60, 90, 120):
    if (capture / f"{frame}.ppm").read_bytes() != (volume / "plain" / f"{frame}.ppm").read_bytes():
        raise ValueError(f"Unmodified primary output changed at frame {frame}")
print(json.dumps({"verticesPerAxis": len(frames)*825, "axesExact": counts, "effectiveInverseFit": {"frames": len(frames), "searchedUlpOffsets": [-2,-1,0,1,2], "uniqueBest": unique_best, "metalExp2Best": exp2_best, "offsetsFromCpu": offsets}, "keyFrames": sites}, indent=2))
