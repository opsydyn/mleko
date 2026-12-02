"""Generate copies of the pinned preset that expose its frame-60 sampling coordinates."""
from pathlib import Path
import hashlib
import sys

original, output = map(Path, sys.argv[1:3])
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
        edit = marker + before + "ret=lerp(ret," + diagnostic + ",step(1.01,time));"
        result = source.replace(marker, edit)
        if warp:
            # Present the encoded history texel without filtering. The trace verifies that
            # its selected source texels are untouched by the frame's overlays.
            result = result[:result.index("comp_1=")] + (
                "comp_1=`shader_body { ret=tex2D(sampler_pc_main, uv-texsize.zw*.5).rgb; }\n"
            )
        (output / (name + ".milk")).write_text(result)
