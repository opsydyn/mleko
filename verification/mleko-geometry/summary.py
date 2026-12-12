"""Replay evidence without a GPU."""
import json,statistics,sys
from pathlib import Path
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent
rows=json.loads((root/'study.json').read_text())['rows']
assert len(rows)==26
for row in rows:
    if row['width']<=1920:assert row['reference']['hash']==row['geometry']['hash']
cases=sorted((r for r in rows if r['width']==3840),key=lambda r:r['index'])
assert len(cases)==20
for name in ['before','after']:
    p=[r[name]['p95'] for r in cases]
    print(name,'median/max p95',statistics.median(p),max(p),'late steps',sum(r[name]['late'] for r in cases))
for metric in ('brightness','motion','edge','dark','frozen'):
    changes=[abs(r['geometry'][metric]-r['reference'][metric]) for r in cases]
    print(metric,'mean absolute change',round(statistics.mean(changes),4),'max',round(max(changes),4),'chapter',1+changes.index(max(changes)))
for i in [8,17]:
    name=root/f'live-{i}.json'
    if name.exists():
        ms=json.loads(name.read_text())['ms']
        print(i+1,'live',len(ms),max(ms),sum(x>=25 for x in ms))
if (root/'history.json').exists():
    for r in json.loads((root/'history.json').read_text()):
        assert r['before']['hashes']==r['after']['hashes']
        print(r['index']+1,r['before']['display'],r['after']['display'])
original=json.loads((Path(__file__).resolve().parent.parent/'mleko-scale/after.json').read_text())['rows']
small={r['index']:r for r in original if r['width']==1920}
assert set(small)==set(range(20))
for name,key in [('projectM','pm'),('reference','after'),('geometry','after')]:
    gaps=[statistics.mean(abs(r[name][metric]-small[r['index']][key][metric]) for r in cases) for metric in ('brightness','motion','edge')]
    print(name,*(round(x,4) for x in gaps),'dark',sum(r[name]['dark'] for r in cases),'frozen',sum(r[name]['frozen'] for r in cases))
print('changed preview streams',sum(r['reference']['hash']!=r['geometry']['hash'] for r in cases))
for r in cases:
    print(r['index']+1,*(round(r[key]['brightness'],3) for key in ('projectM','reference','geometry')),r['before']['p95'],r['after']['p95'])
