"""Capture native motion draws and verify the instrumented reference against its ordinary output."""
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

manifest, reference, output = map(Path, sys.argv[1:])
sources = {row["sha256"]: row for row in json.loads(manifest.read_text())}
controls = json.loads(Path(__file__).with_name("controls.json").read_text())
jobs = []
for entry in controls:
    row = sources[entry["sha256"]]
    source = Path(row["file"]).resolve()
    if hashlib.sha256(source.read_bytes()).hexdigest() != entry["sha256"]:
        raise ValueError(f"Source changed: {source}")
    folder = (output / entry["sha256"]).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, MLEKO_MOTION_CONTROL="1", MLEKO_ORB_DRAWS=str(folder),
               ORB_FRAME=str(entry["frame"]), MLEKO_TRACE=str(folder / "signals"))
    subprocess.run([reference.resolve(), source, folder], env=env, check=True)
    for frame in (1, 30, 60, 90, 120):
        image = f"{frame}.ppm"
        if (folder / image).read_bytes() != (Path(row["reference"]) / image).read_bytes():
            raise ValueError(f"Instrumented output changed: {source}, frame {frame}")
    jobs.append(dict(name=entry["name"], sha256=entry["sha256"], frame=entry["frame"], dir=str(folder)))
(output / "jobs.json").write_text(json.dumps(jobs, indent=2))
