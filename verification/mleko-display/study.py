"""Compare the two Enhanced builds serially, alternating order for every preset."""
import json
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
out, pack, native = [Path(x).resolve() for x in sys.argv[1:]]
from probes import music, before, after
(here/"after.mjs").write_text(after)
previous = json.loads((here.parent/"mleko-blur/measurements.json").read_text())
assert previous["manifest"] == json.loads((out/"manifest.json").read_text())
for f in native.glob("*-pm.*"):
    (out/f.name).symlink_to(f)
runner = (music/"run.py").read_text().replace("browser.mjs","after.mjs")
def baseline(i):
    for width in (1920,3840):
        proc = subprocess.run(["node","--input-type=module","-",out,pack,str(i),str(width),"150"],
                              input=before, text=True, capture_output=True,cwd=here)
        if proc.returncode:
            raise RuntimeError(proc.stderr)
        raw = list(map(float,proc.stdout.split()))
        assert len(raw)==150 and min(raw)>0
        with (out/"baseline.jsonl").open("a") as f:
            print(json.dumps(dict(index=i,width=width,raw=raw,meta=json.loads(proc.stderr))),file=f)
for i in range(20):
    if i%2==0:
        baseline(i)
    subprocess.run(["python3","-c","__file__='run.py'\n"+runner,out,pack,"web",str(i),str(i+1)],cwd=here,check=True)
    if i%2:
        baseline(i)
subprocess.run(["node",music/"metrics.mjs",out],check=True)
current = json.loads((out/"measurements.json").read_text())
assert len(current["rows"])==40
for a,b in zip(previous["rows"],current["rows"]):
    assert a["pm"]==b["pm"] and a["name"]==b["name"] and a["width"]==b["width"]
for index in (8,17):
    live = (music/"live.py").read_text().replace("browser.mjs","after.mjs")
    live = live.replace("1920,3840","3840,").replace("pack,'8'",f"pack,'{index}'")
    live = live.replace("live-{w}",f"live-{index}").replace("waitForTimeout(30000)", "waitForTimeout(60000)")
    subprocess.run(["python3","-c","__file__='live.py'\n"+live,out,pack],cwd=here,check=True)
