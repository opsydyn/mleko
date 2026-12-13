"""Repeat 4K headroom checks with alternating build order."""
from pathlib import Path
from probe import baseline as before, candidate as after
import json, subprocess, sys

here = Path(__file__).resolve().parent
out, pack = map(Path,sys.argv[1:3])
runs = []
for chapter in map(int,sys.argv[3:]):
    builds = [('before', before), ('after', after)]
    for pair in range(4):
        for name, src in builds:
            run = subprocess.run(['node','--input-type=module','-',out,pack,str(chapter-1),'3840','150'],
                                 input=src,cwd=here,text=True,capture_output=True)
            if run.returncode:
                raise RuntimeError(run.stderr)
            raw = list(map(float,run.stdout.split()))
            assert len(raw)==150 and min(raw)>0
            p95=round(sorted(raw[30:])[113],3)
            late=sum(x>1000/60 for x in raw[30:])
            print(chapter,pair,name,p95,late,flush=True)
            runs.append(dict(chapter=chapter,pair=pair,build=name,p95=p95,late=late,
                             raw=raw,meta=json.loads(run.stderr)))
        builds.reverse()
with (out/'repeats.json').open('x') as f:
    json.dump(runs,f,indent=2)
    f.write('\n')
