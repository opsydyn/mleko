"""Emit frame-one native observations of each expression in the original composite."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

source, reference, held, root = map(Path, sys.argv[1:])
original = source.read_bytes()
assert hashlib.sha256(original).hexdigest() == '9efe6160d8f77fe37f88195034b570302ae678d71854ab3beb23ca173788aa63'
terms = {
    "uv": "float3(uv4,0)",
    "first": "GetPixel(uv4+hor)", "left": "GetPixel(uv4-hor)",
    "down": "GetPixel(uv4+ver)", "up": "GetPixel(uv4-ver)",
    "gradient": "float3(.5+dz.x,.5+dz.y,.5)",
    "displaced": "GetPixel(uv4+.2*dz)", "q": "0.5+q1*.01",
    "mus": "mus", "dist": "dist", "inten": "inten*.25",
    "neu": "neu", "ret1": "ret1", "final": "ret",
}
cases = []
for name, expr in terms.items():
    out = root/name
    out.mkdir(parents=True, exist_ok=True)
    file = out/(name+".milk")
    assert original.count(b"comp_42=`}") == 1
    file.write_bytes(original.replace(b"comp_42=`}", ("comp_42=`ret="+expr+";}").encode()))
    env = dict(os.environ, COMPOSITE_CAP=str(out), COMPOSITE_LEVELS="0",
               WIDMO_TEXTURE_DIR=str(Path("packages/widmo/assets").resolve()), WIDMO_TRACE=str(out/"signals"))
    with (out/"native.log").open("w") as log:
        subprocess.run([reference,file,out],env=env,stdout=log,stderr=log,check=True)
    assert (out/"1-main.rgba").read_bytes() == held.read_bytes(), name
    cases.append(dict(i=name,file=str(file),ref=str(out),frames=[1],levels=[]))
(root/"cases.json").write_text(json.dumps(cases))
