"""Generate copies of the pinned preset that expose its sampling coordinates at a selected frame."""
from pathlib import Path
import hashlib
import sys

original, output = map(Path, sys.argv[1:3])
frame = int(sys.argv[3]) if len(sys.argv) == 4 else 60
if frame < 1 or frame > 120:
    raise ValueError("Frame must be in [1, 120]")
# Original shader time at logical frame n is (n+1)/60.
threshold = '1.01' if frame == 60 else f"{(frame + 0.5) / 60:.2f}".lstrip("0")
source = original.read_bytes()
if hashlib.sha256(source).hexdigest() != "0feb561573fa97f3172ed715e98efe729fa2bfb7f65a658bdbac2521ddfb6ae1":
    raise ValueError("Expected the pinned tiling the tube original")
source = source.decode()
output.mkdir(parents=True, exist_ok=True)
for stage in ("main", "feedback", "warpMesh", "dx", "dy", "blur"):
    warp = stage in ("feedback", "warpMesh")
    marker = 'warp_28=`  ret -= 0.005;' if warp else 'comp_28=`ret = .8*ret1;'
    assert source.count(marker) == 1
    for lane in ("x", "y") if stage in ("main", "feedback", "warpMesh") else ("",):
        name = stage + ("-" + lane if lane else "")
        before = ""
        if stage == "blur":
            diagnostic = "GetBlur1(uv)"
        else:
            variable = "(uv-lum(ret1.yx)*.4*sin(h1))" if stage == "feedback" else "uv"
            value = ".5+.5*" + stage if stage in ("dx", "dy") else variable + "." + lane
            if lane:
                before = "float probe=frac(" + value + ");float3 bytes=floor(frac(probe*float3(1,256,65536))*256)/255;"
                diagnostic = "bytes"
            else:
                diagnostic = "floor(frac((" + value + ")*float3(1,256,65536))*256)/255"
        edit = marker + before + "ret=lerp(ret," + diagnostic + ",step(" + threshold + ",time));"
        result = source.replace(marker, edit)
        if warp:
            # Present the encoded history texel without filtering. The trace verifies that
            # its selected source texels are untouched by the frame's overlays.
            result = result[:result.index("comp_1=")] + (
                "comp_1=`shader_body { ret=tex2D(sampler_pc_main, uv-texsize.zw*.5).rgb; }\n"
            )
        (output / (name + ".milk")).write_text(result)
