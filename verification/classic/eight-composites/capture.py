"""Capture native composite inputs. Run from the Mleko root with a patched reference."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

study = Path(__file__).resolve().parent
manifest, reference, destination = map(Path, sys.argv[1:])
destination = destination.resolve()
destination.mkdir(exist_ok=False, parents=True)
entries = {r["sha256"]: r for r in json.loads(manifest.read_text())}
cases = []
for i, record in enumerate(json.loads((study / "controls.json").read_text())):
    entry = entries[record["sha256"]]
    file = Path(entry["file"])
    assert hashlib.sha256(file.read_bytes()).hexdigest() == record["sha256"]
    out = destination / str(i)
    out.mkdir()
    levels = record["levels"]
    env = dict(os.environ, COMPOSITE_CAP=str(out), COMPOSITE_LEVELS=str(max(levels, default=0)),
               MLEKO_TEXTURE_DIR=str(Path("packages/mleko/assets").resolve()), MLEKO_TRACE=str(out/"signals"))
    subprocess.run([reference.resolve(), file, out], env=env, check=True)
    for frame in (1, 30, 60, 90, 120):
        assert (out/f"{frame}.ppm").read_bytes() == (Path(entry["reference"])/f"{frame}.ppm").read_bytes()
    for frame, observations in record["frames"].items():
        for key, digest in observations.get("both", observations["main"])["hashes"].items():
            assert hashlib.sha256((out/f"{frame}-{key}.rgba").read_bytes()).hexdigest() == digest
    cases.append(dict(i=i, name=record["name"], sha256=record["sha256"], levels=levels,
                      frames=list(map(int,record["frames"])), file=str(file), ref=entry["reference"]))
(destination/"cases.json").write_text(json.dumps(cases))
