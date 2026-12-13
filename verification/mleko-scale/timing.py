"""Time both bundles without readback, then replay the two heavy scenes live."""
from sweep import run,baseline,candidate,focus,widths,here,music,out,pack
import json,subprocess
rows=[]
for i in range(20):
    for w in widths(i):
        pair=[('before',baseline),('after',candidate)]
        if i%2: pair.reverse()
        row=dict(index=i,width=w)
        for label,js in pair:
            data,meta=run(js,i,w,150)
            raw=list(map(float,data.split()))
            assert len(raw)==150 and min(raw)>0
            row[label]=dict(raw=raw,p95=round(sorted(raw[30:])[113],3),
                            late=sum(x>1000/60 for x in raw[30:]),meta=meta)
        rows.append(row)
        print(i+1,w,row['before']['p95'],row['after']['p95'],flush=True)
with (out/'timing.json').open('x') as f:
    json.dump(rows,f,indent=2)
    f.write('\n')
(here/'after.mjs').write_text(candidate)
for index in (8,17):
    live=(music/'live.py').read_text().replace('browser.mjs','after.mjs')
    live=live.replace('1920,3840','3840,').replace("pack,'8'",f"pack,'{index}'")
    live=live.replace('live-{w}',f'live-{index}').replace('waitForTimeout(30000)','waitForTimeout(60000)')
    subprocess.run(['python3','-c',"__file__='live.py'\n"+live,out,pack],cwd=here,check=True)
