"""Replay Enhanced with bounded warp writes. Use a fresh output directory."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
music = here.parent / "music-4.1.8"
out, pack, native = [Path(x).resolve() for x in sys.argv[1:4]]
phase = sys.argv[4]
before = json.loads((here.parent / "mleko-enhanced/enhanced/measurements.json").read_text())
assert json.loads((native / "manifest.json").read_text()) == before["manifest"]
bundle, = (here.parents[1] / "apps/playground/dist/assets").glob("index-*.js")
digest = hashlib.sha256(bundle.read_bytes()).hexdigest()
assert digest == "cdc62c219963cfd6ceb63d84be464a5b161d092d247dd4490c358f8fefaa5e19"
src = (music / "browser.mjs").read_text()
for key, value in [
    ("a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c", digest),
    ("k3(m,we)", "k3(f,we)"),
    ("profile=authentic", "profile=enhanced"),
]:
    assert src.count(key) == 1
    src = src.replace(key, value)
(here / "browser.mjs").write_text(src)
focus = [6, 7, 9, 18]
if phase == "focus":
    for path in [native/"manifest.json", native/"music.f32", *native.glob("*-pm.*")]:
        (out/path.name).symlink_to(path)
elif phase != "rest":
    raise ValueError(phase)
for index in focus if phase == "focus" else [i for i in range(20) if i not in focus]:
    subprocess.run(["python3", "-c", "__file__='run.py'\n" + (music/"run.py").read_text(),
                    out, pack, "web", str(index), str(index+1)], cwd=here, check=True)
subprocess.run(["node", music/"metrics.mjs", out, "partial"], check=True)
if phase == "rest":
    after = json.loads((out/"measurements.json").read_text())
    assert len(after["rows"]) == 40
    for a, b in zip(before["rows"], after["rows"]):
        assert a["pm"] == b["pm"] and a["name"] == b["name"] and a["width"] == b["width"]
    subprocess.run(["python3", "-c", "__file__='live.py'\n" + (music/"live.py").read_text(),
                    out, pack], cwd=here, check=True)
