"""Capture the first lit draw and first lit warp using the patches described in RESULTS.md."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

reference, pack, work = (Path(arg).resolve() for arg in sys.argv[1:])
root = Path(__file__).resolve().parents[4]
rows = json.loads((root / "verification/classic/noise-mq/corpus.json").read_text())["rows"]
names = {"ORB - Inferno", "ORB - Pastel Primer", "ORB - Quicksand"}
jobs = []


def capture(file, dest, frame, **options):
    dest.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, WIDMO_TEXTURE_DIR=str(root / "packages/widmo/assets"),
               WIDMO_TRACE=str(dest / "signals.f32"), WIDMO_ORB_DRAWS=str(dest),
               ORB_FRAME=str(frame), **options)
    with (dest / "native.log").open("w") as log:
        subprocess.run([reference, file, dest], env=env, check=True, stdout=log, stderr=log)


for row in rows:
    original = pack / row["name"]
    if original.stem not in names:
        continue
    source = original.read_bytes()
    assert hashlib.sha256(source).hexdigest() == row["sha256"]
    scan = work / "scan" / row["sha256"]
    capture(original, scan, 120, MQ_ONSET="1", WIDMO_TRACE_DIGESTS="1")
    draws = [line.split()[1:] for line in (scan / "native.log").read_text().splitlines()
             if line.startswith("mq ")]
    first = next(row for row in draws if int(row[2]))
    frame = next(int(f) for f, label, lit in draws if label == "warp" and int(lit))
    for fixed in (False, True):
        file = original
        if fixed:
            file = work / (original.stem + " fixed.milk")
            assert source.count(b"sampler_noise_mq, uv2") == 1
            file.write_bytes(source.replace(b"sampler_noise_mq, uv2",
                                            b"sampler_noise_mq, float2(0.125,0.875)"))
        sha = hashlib.sha256(file.read_bytes()).hexdigest()
        dest = work / "native" / sha
        capture(file, dest, frame, WIDMO_WARP_CONTROL="1")
        assert (dest / "input.rgba").read_bytes() == (dest / "motion.rgba").read_bytes()
        if not fixed and int(first[0]) != frame:
            capture(file, work / "onsets" / sha, int(first[0]))
        jobs.append(dict(name=file.stem, file=str(file), sha256=sha, frame=frame, firstLitDraw=first))
assert len(jobs) == 6
(work / "all.json").write_text(json.dumps(jobs, indent=2))
