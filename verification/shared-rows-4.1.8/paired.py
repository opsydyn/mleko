"""Alternate order by preset. Both preview servers must be local and serially idle."""
import json
from pathlib import Path
import subprocess
import sys

here = Path(__file__).resolve().parent
scratch, pack = map(Path,sys.argv[1:])
output = []
for i in range(20):
    for version in (["before","after"] if i%2==0 else ["after","before"]):
        path = here if version=="after" else here.parent/"music-4.1.8"
        src = (path/"browser.mjs").read_text()
        if version=="before":
            src = src.replace("127.0.0.1:48768","127.0.0.1:48769")
        result = subprocess.run(["node","--input-type=module","-",scratch,pack,str(i),"1920","150"],
            cwd=here,input=src,text=True,capture_output=True,check=True)
        frames = [round(float(t),3) for t in result.stdout.splitlines()]
        assert len(frames)==150
        meta=json.loads(result.stderr)
        output.append(dict(index=i,build=version,frames=frames,p95=sorted(frames[30:])[113],meta=meta))
    print(i,flush=True)
with (scratch/"paired.json").open("x") as f:
    json.dump(output,f,indent=2)
    f.write("\n")
