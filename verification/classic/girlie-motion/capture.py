"""Capture ordinary, unblended and fragment-count draws at frame 2."""
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

reference, manifest, output = (Path(arg).resolve() for arg in sys.argv[1:])
jobs = []
for row in json.loads(manifest.read_text()):
    if row["name"] not in {"martin - girlie affairs"}:
        continue
    source = Path(row["file"])
    assert hashlib.sha256(source.read_bytes()).hexdigest() == row["sha256"]
    folder = output / row["sha256"]
    for mode, flags in [("ordinary", {}), ("coverage", {"ORB_COVERAGE": "1"}),
                        ("count", {"ORB_COUNT": "1"})]:
        dest = folder if mode == "ordinary" else folder / mode
        dest.mkdir(parents=True, exist_ok=True)
        env = dict(os.environ, MLEKO_MOTION_CONTROL="1", ORB_FRAME="2",
                   MLEKO_ORB_DRAWS=str(dest), MLEKO_TRACE=str(dest / "signals.f32"), **flags)
        with (dest / "log").open("w") as log:
            subprocess.run([reference, source, dest], env=env, check=True, stdout=log, stderr=log)
        if mode == "ordinary":
            for frame in (1, 30, 60, 90, 120):
                filename = f"{frame}.ppm"
                assert (dest / filename).read_bytes() == (Path(row["reference"]) / filename).read_bytes()
        else:
            for filename in ("previous.rgba", "map.bin"):
                assert (dest / filename).read_bytes() == (folder / filename).read_bytes()
    assert (folder / "lines.txt").read_bytes() == (folder / "coverage/lines.txt").read_bytes()
    jobs.append(dict(**row, dir=str(folder)))
assert len(jobs) == 1
source = Path(jobs[0]["file"]).read_bytes()
entries = re.findall(rb"^per_frame_(\d+)=", source, re.M | re.I)
index = max(map(int, entries)) + 1
off = output / "motion-off.milk"
off.write_bytes(source + f"\nper_frame_{index}=mv_a=0;\n".encode())
dest = output / "off"
dest.mkdir()
subprocess.run([reference, off, dest], env=dict(os.environ, MLEKO_TRACE=str(dest / "signals")), check=True)
(output / "jobs.json").write_text(json.dumps(jobs, indent=2))
