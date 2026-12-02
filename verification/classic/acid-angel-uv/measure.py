"""Compare two top-down RG32F UV maps at the 640 x 400 reference resolution."""
from array import array
from hashlib import sha256
import json
from math import ceil, floor, hypot, isfinite
from pathlib import Path
import sys

width, height = 640, 400
count = width * height


def read(path):
    raw = Path(path).read_bytes()
    uv = array("f")
    uv.frombytes(raw)
    if sys.byteorder != "little":
        uv.byteswap()
    if len(uv) != 2 * count or not all(map(isfinite, uv)):
        raise ValueError("Expected a finite 640 x 400 little-endian RG32F image")
    return uv, sha256(raw).hexdigest()


def stats(values):
    ordered = sorted(values)
    return dict(mean=sum(values) / count, p95=ordered[ceil(.95 * count) - 1],
                p99=ordered[ceil(.99 * count) - 1], maximum=ordered[-1])


native, native_hash = read(sys.argv[1])
widmo, widmo_hash = read(sys.argv[2])
dx = [(b-a)*width for a, b in zip(native[0::2], widmo[0::2])]
dy = [(b-a)*height for a, b in zip(native[1::2], widmo[1::2])]
distances = [hypot(x, y) for x, y in zip(dx, dy)]
peak = distances.index(max(distances))
result = dict(nativeSHA256=native_hash, widmoSHA256=widmo_hash, pixels=count,
              absoluteU=stats(list(map(abs, dx))), absoluteV=stats(list(map(abs, dy))),
              distanceTexels=stats(distances), peakPixel=[peak % width, peak // width],
              aboveOneThousandthTexel=sum(d > .001 for d in distances),
              maxIdealBilinearDelta8Bit=255 * max(abs(x)+abs(y) for x,y in zip(dx,dy)),
              nativeOutsideUnitSquare=sum(not (0 <= native[2*i] < 1 and 0 <= native[2*i+1] < 1) for i in range(count)),
              differentRepeatTile=sum(any(floor(native[2*i+j]) != floor(widmo[2*i+j]) for j in (0,1)) for i in range(count)))
if "--identity" in sys.argv[3:]:
    # Pixel centres plus the warp shader's half-texel translation.
    result["maxIdentityErrorTexels"] = {
        name: max(hypot(uv[2*i]*width - (i % width + 1),
                        uv[2*i+1]*height - (i // width + 1)) for i in range(count))
        for name, uv in [("native",native), ("widmo",widmo)]}
print(json.dumps(result, indent=2))
