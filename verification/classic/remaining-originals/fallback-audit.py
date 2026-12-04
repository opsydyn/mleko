"""Record shader fallback by stage on every original outstanding at baseline."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

pack, reference, baseline, output = map(Path, sys.argv[1:])
with tempfile.TemporaryDirectory() as d, output.open("w") as out:
    for row in json.loads(baseline.read_text())["rows"]:
        if row["status"] == "matched":
            continue
        file = pack / row["name"]
        assert hashlib.sha256(file.read_bytes()).hexdigest() == row["sha256"]
        run = subprocess.run([reference, file, d], capture_output=True, env=dict(os.environ,
            WIDMO_TEXTURE_DIR=str(Path("packages/widmo/assets").resolve()),WIDMO_TRACE=str(Path(d)/"trace")))
        stderr = run.stderr.decode(errors="replace")
        if run.returncode != 0 and not (run.returncode == 2 and "Preset failed:" in stderr):
            raise RuntimeError((file,run.returncode,stderr))
        stages = re.findall(r"^\[WIDMO fallback (warp|composite)\] (.*)$",stderr,re.M)
        print(json.dumps(dict(name=row["name"],status=row["status"],loaded=run.returncode==0,
                              fallbacks=stages),ensure_ascii=False),file=out,flush=True)
