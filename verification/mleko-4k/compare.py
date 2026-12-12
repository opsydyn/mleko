"""Same music and hardware, fresh Chrome for every case. Keep both arms."""
import json
import subprocess
import sys
from pathlib import Path
from statistics import median

here = Path(__file__).resolve().parent
out, pack = [Path(arg).resolve() for arg in sys.argv[1:]]
source = (here.parent/"shared-rows-4.1.8/surfaces.py").read_text()
source = source.replace("path = here if build==\"after\" else here.parent/\"music-4.1.8\"", "path = here")
source = source.replace("path/\"browser.mjs\"", "path/f'{build}.mjs'")
for index in (8, 17):
    surfaces = subprocess.check_output(["python3", "-c", "__file__='surfaces.py'\n" +
        source.replace('pack,"8",',f'pack,"{index}",'), out, pack], cwd=here)
    report = json.loads(surfaces)
    (out/f"surfaces-{index}.json").write_bytes(surfaces)
    for w in (1920, 3840):
        print(index, w, "same", sum(a==b for a,b in zip(report[f"before-{w}"],report[f"after-{w}"])), flush=True)
for index in (8, 17):
    runs = []
    for build in ["before","after","after","before","after","before","before","after"]:
        result = subprocess.run(["node", here/f"{build}.mjs", out, pack, str(index), "3840", "150"],
                                check=True, capture_output=True, text=True)
        raw = list(map(float,result.stdout.split()))
        assert len(raw)==150 and min(raw)>0
        ms = sorted(raw[30:])
        runs.append(dict(build=build, raw=raw, meta=json.loads(result.stderr),
                         p95=ms[113], over=sum(t>1000/60 for t in ms)))
        print(index, build, round(ms[113],2), runs[-1]["over"], flush=True)
    with (out/f"paired-{index}.json").open("x") as f:
        json.dump(runs, f, indent=2)
        f.write("\n")
