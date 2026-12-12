"""Repeat the entire Enhanced music comparison and live 4K scheduling probes."""
from pathlib import Path
import json
import subprocess
import sys

here = Path(__file__).resolve().parent
out, pack, native = [Path(a).resolve() for a in sys.argv[1:]]
music = here.parent/"music-4.1.8"
def run(script, *args):
    subprocess.run(["python3", "-c", "__file__='probe.py'\n"+script, out, pack, *args],
                   cwd=here, check=True)

for f in native.glob("*-pm.*"):
    (out/f.name).symlink_to(f)
run((music/"run.py").read_text().replace("browser.mjs", "after.mjs"), "web", "0", "20")
subprocess.run(["node",music/"metrics.mjs",out],check=True)
before = json.loads((here.parent/"mleko-bounded/measurements.json").read_text())
after = json.loads((out/"measurements.json").read_text())
assert before["manifest"] == after["manifest"] and len(after["rows"]) == 40
for a,b in zip(before["rows"],after["rows"]):
    assert a["pm"] == b["pm"] and a["name"] == b["name"] and a["width"] == b["width"]
    if a["web"]["hash"] != b["web"]["hash"]:
        print("Inspect", b["index"], b["width"], flush=True)
for i in (8,17):
    for build in ("before","after"):
        live = (music/"live.py").read_text().replace("browser.mjs",build+".mjs")
        live = live.replace("1920,3840","3840,").replace("pack,'8'",f"pack,'{i}'")
        run(live.replace("live-{w}",f"live-{i}-{build}"))
