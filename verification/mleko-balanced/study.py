"""Compare fresh manual recordings with the retained approved grid."""
from probes_balanced import *
import subprocess,json,hashlib
from sweep import run
out,pack=map(Path,sys.argv[1:])
old=json.loads((scale/'after.json').read_text())
assert old['manifest']==json.loads((out/'manifest.json').read_text())
metrics=(music/'metrics.mjs').read_text()
js=metrics[:metrics.index('const rows = [];')]+"""
const {levels,motionSeries,...row}=visual(readFileSync(process.argv[3]));
console.log(JSON.stringify(row));
"""
rows=[]
for i in [8,1,2,17]+[n for n in range(20) if n not in (8,1,2,17)]:
    for w in ([3840,1920,2560,1280] if i==8 else [3840,1920] if i in (1,2,17) else [3840]):
        base=next(x for x in old['rows'] if x['index']==i and x['width']==w)
        row=dict(index=i,width=w,name=base['name'],reference=base['after'],nativeGrid=base['before'],projectM=base['pm'])
        data,meta=run(after,i,w,480)
        file=out/f'{i:02}-{w}.rgb'
        assert len(data)==20736000
        file.write_bytes(data)
        row['balanced']=json.loads(subprocess.check_output(['node','--input-type=module','-',out,file],input=js,text=True))
        row['gpu']=meta
        if w!=3840: assert row['balanced']['hash']==row['reference']['hash']
        pair=[('before',before),('after',after)]
        if i%2:pair.reverse()
        for key,src in pair:
            raw,gpu=run(src,i,w,150)
            ms=list(map(float,raw.split()))
            assert len(ms)==150 and min(ms)>0
            row[key]=dict(raw=ms,p95=round(sorted(ms[30:])[113],3),late=sum(x>1000/60 for x in ms[30:]),gpu=gpu)
        print(i+1,w,*[row[k]['p95'] for k in ['before','after']],*[round(row[k]['brightness'],3) for k in ['reference','balanced']],flush=True)
        rows.append(row)
with (out/'study.json').open('x') as f:
    json.dump(dict(manifest=old['manifest'],rows=rows),f,indent=2)
    f.write('\n')
