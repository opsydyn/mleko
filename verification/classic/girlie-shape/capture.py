import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

manifest, reference, root = map(lambda p: Path(p).resolve(), sys.argv[1:])
row = next(r for r in json.loads(manifest.read_text()) if r["name"] == "martin - girlie affairs")
source = Path(row["file"])
data = source.read_bytes()
assert hashlib.sha256(data).hexdigest() == row["sha256"]
assert data.count(b"shapecode_0_enabled=1") == 1 and b"shape_0_per_frame19=" not in data
for name, content in {
    "original": data,
    "shape-off": data.replace(b"shapecode_0_enabled=1", b"shapecode_0_enabled=0"),
    "fill-off": data + b"\nshape_0_per_frame19=a=0;a2=0;\n",
    "outline-off": data + b"\nshape_0_per_frame19=border_a=0;\n",
}.items():
    dest = root / name
    dest.mkdir(exist_ok=True)
    file = source if name == "original" else dest / (name + ".milk")
    if name != "original":
        file.write_bytes(content)
    env = dict(os.environ, ORB_FRAME="30", MLEKO_TRACE=str(dest/"signals"), MLEKO_ORB_DRAWS=str(dest))
    with (dest/"native.log").open("w") as log:
        subprocess.run([reference, file, dest], env=env, stdout=log, stderr=log, check=True)
for frame in [1, 30, 60, 90, 120]:
    ppm = f"{frame}.ppm"
    assert (root/"original"/ppm).read_bytes() == (Path(row["reference"])/ppm).read_bytes()
assert (root/"original"/"shape-fill.rgba").is_file()
(root/"subject.json").write_text(json.dumps(row))
