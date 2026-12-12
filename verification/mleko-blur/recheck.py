"""Repeat chapter 03 on both builds and verify against the compared frames."""
from pathlib import Path
import json
import sys
import subprocess
import hashlib

here = Path(__file__).resolve().parent
out, pack = [Path(x).resolve() for x in sys.argv[1:]]
from probes import before, after
checks = []
for build, browser, root in [
    ("before",before,here.parent/"mleko-4k"), ("after",after,out)
]:
    rows = json.loads((root/"measurements.json").read_text())["rows"]
    for width in (1920,3840):
        run = subprocess.run(["node","--input-type=module","-",out,pack,"2",str(width),"480"],
                             input=browser.encode(),cwd=here,capture_output=True)
        if run.returncode:
            raise RuntimeError(run.stderr.decode())
        record, = [r for r in rows if r["index"]==2 and r["width"]==width]
        digest = hashlib.sha256(run.stdout).hexdigest()
        checks.append(dict(build=build,width=width,meta=json.loads(run.stderr),hash=digest,
                           match=digest==record["web"]["hash"]))
        print(build,width,checks[-1]["match"],flush=True)
with (out/"repeat.json").open("x") as f:
    json.dump(checks,f,indent=2)
    f.write("\n")
