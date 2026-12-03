"""Prepare draw snapshots and startup digests from the pinned unmodified replay."""
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

manifest, reference, textures, output = map(Path, sys.argv[1:])
entries = {r["name"]: r for r in json.loads(manifest.read_text())}
observations = json.loads(Path(__file__).with_name("stages.json").read_text())
output.mkdir(parents=True, exist_ok=False)
jobs = []
for index, observed in enumerate(observations):
    entry = entries[observed["name"]]
    preset = Path(entry["file"])
    assert hashlib.sha256(preset.read_bytes()).hexdigest() == observed["sha256"]
    directory = output.resolve() / str(index)
    directory.mkdir()
    frame = observed["frame"]
    onset = observed["firstHistoryDifference"]["frame"]
    env = dict(os.environ, WIDMO_TEXTURE_DIR=str(textures.resolve()),
               WIDMO_TRACE=str(directory / "signals.f32"), WIDMO_ORB_DRAWS=str(directory))
    env.pop("WIDMO_TRACE_DIGESTS", None)
    command = [reference.resolve(), preset, directory]
    subprocess.run(command, env=dict(env, ORB_FRAME=str(frame)), check=True)
    golden = Path(entry["reference"]) / f"{frame}.ppm"
    if (directory / golden.name).read_bytes() != golden.read_bytes():
        raise ValueError(f"Stage readback changed the presented image for {preset}")
    for raw in directory.glob("*.rgba"):
        raw.with_suffix(".gz").write_bytes(gzip.compress(raw.read_bytes(), compresslevel=1))
        raw.unlink()
    result = subprocess.run(command, env=dict(env, ORB_FRAME=str(onset), WIDMO_TRACE_DIGESTS="1"),
                            check=True, stdout=subprocess.PIPE, text=True)
    digests = {}
    for line in result.stdout.splitlines():
        if line.startswith("digest "):
            _, tick, label, value = line.split()
            digests.setdefault(tick, {})[label] = value
    if set(digests) != {str(tick) for tick in range(1, onset + 1)}:
        raise ValueError(f"Incomplete startup capture for {preset}")
    (directory / "digests.json").write_text(json.dumps(digests))
    if frame > 1:
        first = observed["firstHistoryDifference"]
        with tempfile.TemporaryDirectory(dir=directory) as scratch:
            subprocess.run([reference.resolve(), preset, scratch], check=True,
                           env=dict(env, ORB_FRAME=str(onset), WIDMO_ORB_DRAWS=scratch))
            pixels = (Path(scratch) / (first["key"] + ".rgba")).read_bytes()
            if hashlib.sha256(pixels).hexdigest() != first["native"]:
                raise ValueError(f"Startup stage differs for {preset}")
            (directory / "onset.gz").write_bytes(gzip.compress(pixels, compresslevel=1))
    for generated in directory.glob("*.ppm"):
        generated.unlink()
    (directory / "signals.f32").unlink()
    jobs.append(dict(**entry, dir=str(directory), observed=observed))
(output / "jobs.json").write_text(json.dumps(jobs))
