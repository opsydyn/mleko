"""Run one renderer at a time. Keep all unencoded samples in a fresh scratch directory."""
import json, os, re, subprocess, sys, time
from pathlib import Path

here = Path(__file__).resolve().parent
d, pack = map(Path,sys.argv[1:3])
cases = json.loads((d/'manifest.json').read_text())['cases']
def run(tag, args, video=False):
    output = d/(tag+('.rgb' if video else '.txt'))
    env = dict(os.environ,MLEKO_TRACE='/dev/null',MLEKO_TEXTURE_DIR=str(here.parents[1]/'packages/mleko/assets'))
    samples = []
    with output.open('xb') as out, (d/(tag+'.log')).open('x') as log:
        proc = subprocess.Popen(args,stdout=out,stderr=log,env=env)
        while proc.poll() is None:
            stats = subprocess.check_output(['ioreg','-r','-c','AGXAccelerator'])
            match = re.search(rb'"Device Utilization %"=(\d+)',stats)
            if match:
                samples.append(int(match[1]))
            time.sleep(.2)
        if proc.returncode:
            raise RuntimeError(tag+' '+(d/(tag+'.log')).read_text()[-1200:])
    if video:
        assert output.stat().st_size==320*180*3*120
    else:
        assert len(output.read_text().splitlines())==150
    (d/(tag+'.gpu')).write_text(json.dumps(samples))
    print(tag,len(samples),flush=True)

for i,row in enumerate(cases):
    if i not in range(int(sys.argv[4]),int(sys.argv[5])): continue
    for w in [1920,3840]:
        for video in [False,True]:
            tag=f"{i:02}-{w}-"+('video' if video else 'time')
            if sys.argv[3]=='native':
                run(tag+'-pm',[d/'reference',pack/row['name'],d/'music.f32',str(w),'480' if video else '150'],video)
            else:
                run(tag+'-web',['node',here/'browser.mjs',d,pack,str(i),str(w),'480' if video else '150'],video)
