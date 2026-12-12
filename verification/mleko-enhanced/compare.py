"""Run the two Mleko modes serially, alternating order for each preset."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
music = here.parent / "music-4.1.8"
root, pack, native = map(lambda p: Path(p).resolve(), sys.argv[1:])
manifest = json.loads((native / "manifest.json").read_text())
previous = json.loads((here.parent / "shared-rows-4.1.8/measurements.json").read_text())
assert manifest == previous['manifest']
bundle, = (here.parents[1] / "apps/playground/dist/assets").glob("index-*.js")
digest = hashlib.sha256(bundle.read_bytes()).hexdigest()
assert digest == "aef0abf82117bdf5ae3bc7ec330be29577ac6c2c6adbb81c017dc316490125d1", "Review the probe injection sites for this build"
template = (music / "browser.mjs").read_text()
for a,b in [
    ("a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c",digest),
    ("widmoGraph:{step:ye.step","widmoGraph:{step:P.step"),
    ("widmoGraph:{reset:ye.reset,step:ye.step","widmoGraph:{reset:P.reset,step:P.step"),
]:
    assert a in template
    template = template.replace(a,b)
modes = ["authentic","enhanced"]
for mode in modes:
    folder = root / mode
    folder.mkdir(exist_ok=True)
    for name in ["manifest.json","music.f32"]:
        if not (folder/name).exists():
            (folder/name).symlink_to(native/name)
    for path in native.glob("*-pm.*"):
        if not (folder/path.name).exists():
            (folder/path.name).symlink_to(path)
    (here/f"{mode}.mjs").write_text(template.replace("profile=authentic","profile="+mode))
for i in range(20):
    for mode in modes[::1 if i%2==0 else -1]:
        folder = root / mode
        runner = (music/"run.py").read_text().replace("here/'browser.mjs'",f"here/'{mode}.mjs'")
        subprocess.run(["python3","-c","__file__='run.py'\n"+runner,folder,pack,"web",str(i),str(i+1)],cwd=here,check=True)
for mode in modes:
    folder = root / mode
    subprocess.run(["node",music/"metrics.mjs",folder],check=True)
    rows = json.loads((folder/"measurements.json").read_text())['rows']
    assert len(rows)==40
    for a,b in zip(rows,previous['rows']):
        assert a['pm']['hash']==b['pm']['hash']
    live = (music/"live.py").read_text().replace("here/'browser.mjs'",f"here/'{mode}.mjs'")
    subprocess.run(["python3","-c","__file__='live.py'\n"+live,folder,pack],cwd=here,check=True)
print(digest)
