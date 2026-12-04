"""Distinguish native preset rejection from renderer gaps on the pinned import-failure cohort."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

pack, reference, baseline, output = map(Path, sys.argv[1:])
rows = json.loads(baseline.read_text())["rows"]
env = dict(os.environ, WIDMO_TEXTURE_DIR=str(Path("packages/widmo/assets").resolve()))
with output.open("w") as out:
    for row in rows:
        if row["status"] != "import-error":
            continue
        file = pack / row["name"]
        assert hashlib.sha256(file.read_bytes()).hexdigest() == row["sha256"]
        with tempfile.TemporaryDirectory() as d:
            result = subprocess.run([reference, file, d], env=dict(env, WIDMO_TRACE=str(Path(d)/"signals.f32")), capture_output=True)
            log = result.stderr.decode(errors="replace")
            if result.returncode == 2 and "Preset failed:" in log:
                outcome = {"native":"rejected","reason":log.split("Preset failed:")[-1].strip().removeprefix(str(file)).strip()}
            elif result.returncode == 0:
                hashes = {}
                for frame in (1,30,60,90,120):
                    data = (Path(d)/f"{frame}.ppm").read_bytes()
                    assert data.startswith(b"P6\n640 400\n255\n") and len(data)==768015
                    hashes[frame] = hashlib.sha256(data).hexdigest()
                outcome = {"native":"rendered","checkpoints":hashes}
            else:
                raise RuntimeError((file,result.returncode,log[-1000:]))
        print(json.dumps(dict(name=row["name"],sha256=row["sha256"],error=row["error"],**outcome),ensure_ascii=False),file=out,flush=True)
