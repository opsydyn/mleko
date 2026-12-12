"""Replay aggregate checks without a browser or the original music files."""
import json,sys,statistics
from pathlib import Path
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent
read=lambda f:json.loads((root/f).read_text())
rows=read('after.json')['rows']
assert len(rows)==52
for e in ['pm','authentic','before','after']:
    a=[x[e] for x in rows if x['width']==1920]
    b=[x[e] for x in rows if x['width']==3840]
    assert len(a)==len(b)==20
    print(e,'4K near-black',sum(x['dark'] for x in b),'identical pairs',sum(x['frozen'] for x in b))
    for k in ['brightness','edge','motion']:
        d=[abs(x[k]-y[k]) for x,y in zip(a,b)]
        print(k,round(statistics.mean(d),4),'max',round(max(d),4),'chapter',d.index(max(d))+1)
assert all(x['before']['hash']==x['after']['hash'] for x in rows if x['width']==1920)
for x in rows:
    if x['after']['dark']>x['before']['dark']:
        print('More dark samples',x['index']+1,x['width'],x['before']['dark'],x['after']['dark'])
if (root/'timing.json').exists():
    timing=read('timing.json')
    assert len(timing)==len(rows)
    for w in (1280,1920,2560,3840):
        for e in ('before','after'):
            cases=[r[e] for r in timing if r['width']==w]
            p=[x['p95'] for x in cases]
            print(w,e,len(p),'median',round(statistics.median(p),3),'max',max(p),'late',sum(x['late'] for x in cases))
            for x in cases:
                assert len(x['raw'])==150 and round(sorted(x['raw'][30:])[113],3)==x['p95']
                assert not x['meta']['fallback']
    print('over budget',[(x['index']+1,x['width'],x['after']['p95']) for x in timing if x['after']['p95']>1000/60])
for i in [8,17]:
    if (root/f'live-{i}.json').exists():
        ms=read(f'live-{i}.json')['ms']
        print('live',i+1,len(ms),max(ms),sum(x>=25 for x in ms))
if (root/'history.json').exists():
    history=read('history.json')
    assert len(history)==12
    for r in history:
        base=next(x['before'] for x in history if x['index']==r['index'] and x['width']==1920)
        assert r['after']['hashes']==base['hashes']
        if r['width']==3840:
            print(r['index']+1, [r[k]['display'] for k in ['before','after']])
