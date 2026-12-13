"""Run with the eight-composites patched reference, original preset, held capture and output directory."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

reference, preset, held, out = map(Path, sys.argv[1:])
source = preset.read_bytes()
assert hashlib.sha256(source).hexdigest() == "2b599677e16fa853d99c10e4fc55574dfb24a0e00bc19636cbba9fcb0406dd2b"
assert source.count(b"comp_18=`}") == 1
cases = []
terms = {
    "coordinates": "float3(uv_orig,0)", "center": "GetBlur1(uv_orig)",
    "right": "GetBlur1(uv_orig+float2(1,0)*d)", "left": "GetBlur1(uv_orig-float2(1,0)*d)",
    "down": "GetBlur1(uv_orig+float2(0,1)*d)", "up": "GetBlur1(uv_orig-float2(0,1)*d)",
    "dx": ".5+.5*dx", "dy": ".5+.5*dy", "z": "z", "y": "y", "final": "ret",
}
for name, term in terms.items():
    case = out/name
    case.mkdir(exist_ok=True, parents=True)
    file = case/(name+".milk")
    file.write_bytes(source.replace(b"comp_18=`}", ("comp_18=`ret="+term+";}").encode()))
    env = dict(os.environ, COMPOSITE_CAP=str(case), COMPOSITE_LEVELS="1",
               MLEKO_TEXTURE_DIR=str(Path("packages/mleko/assets").resolve()), MLEKO_TRACE=str(case/"signals"))
    with (case/"native.log").open("w") as log:
        subprocess.run([reference,file,case],env=env,stdout=log,stderr=log,check=True)
    for key in ("main","blur1"):
        assert (case/f"30-{key}.rgba").read_bytes() == (held/f"30-{key}.rgba").read_bytes()
    cases.append(dict(i=name,file=str(file),ref=str(case),frames=[30],levels=[1]))
(out/"cases.json").write_text(json.dumps(cases))
