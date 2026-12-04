"""Validate bracketing tiles, compare model thresholds, and report the unresolved sample."""
import csv
import json
from pathlib import Path
import sys
from fixtures import cases, names, f32

root, output = map(Path, sys.argv[1:3])
coarse=json.loads((root/'coarse/rows.json').read_text())
fine=json.loads((root/'fine/rows.json').read_text())
brackets=json.loads((root/'fine/brackets.json').read_text())
def label(r):
    h,v=r['horizontal'][0]==0,r['vertical'][0]==0
    return ('H' if h else 'V') if h!=v else '?'
def staged_value(v,k):
    n=[320,200][k%2]
    return f32(f32(v*n)+n)*256
def staged_axis(v):
    p=[int(staged_value(x,k)+.5) for k,x in enumerate(v)]
    return 'H' if abs(p[2]-p[0])>=abs(p[3]-p[1]) else 'V'

def tile(b,i):
    t=cases[i]['tile']
    x=t%20*32;y=t//20*32
    return b''.join(b[4*((y+j)*640+x):4*((y+j)*640+x+32)] for j in range(32))

# Controls at the unchanged starting point must match the old experiment.
for k in range(4):
    data=(root/'coarse/native'/f'sheet-{49*k+24}.rgba').read_bytes()
    for i,case in enumerate(cases):
        r=coarse[(49*k+24)*9+i]
        assert r['v']==case['vertices']
        assert r['staged'][2]==case['observedPeak']
        assert min(r['horizontal'][2],r['vertical'][2])==case['alternativePeak']
        if len(sys.argv)>3:
            old=(Path(sys.argv[3])/f"sheet-{case['sheet']}.rgba").read_bytes()
            assert tile(old,i)==tile(data,i)
rows=[]
localized=[]
for b in brackets:
    i,k=b['case'],b['component']
    left,right,model=[fine[9*(3*k+s)+i] for s in range(3)]
    original=cases[i]['vertices']
    for r,target in [(left,'lo'),(right,'hi'),(model,'predHi')]:
        assert r['v'][k]==b[target] and all(r['v'][j]==original[j] for j in range(4) if j!=k)
    assert (label(left),label(right))==(b['left'],b['right'])
    assert staged_axis(model['v'])==b['right']
    assert model['staged']==model['horizontal' if b['right']=='H' else 'vertical']
    row=dict(sheet=cases[i]['sheet'],tile=cases[i]['tile'],component=names[k],
             nativeLo=b['lo'],nativeHi=b['hi'],nativeBefore=b['left'],nativeAfter=b['right'],
             stagedHi=b['predHi'],ulpDifference=b['ulpDelta'],
             differenceInGridCells=(b['hi']-b['predHi'])*[320,200][k%2]*256)
    rows.append(row)
    if abs(b['ulpDelta'])==1:
        assert original[k] in [b['hi'],b['lo']]
        neighbor=left if original[k]==b['hi'] else right
        assert neighbor['staged'][0]==0
        localized.append(dict(**row,original=original[k],neighbor=neighbor['v'][k],
            neighborStagedPeak=neighbor['staged'][2],
            viewportProducts=[f32(b[key]*[320,200][k%2]) for key in ['lo','hi']],
            stagedLoBeforeGridRounding=staged_value(b['lo'],k),
            stagedHiBeforeGridRounding=staged_value(b['hi'],k)))
assert len({(p['sheet'],p['tile']) for p in localized})==len(localized)==8
assert len(rows)==32
with (output/'brackets.csv').open('w') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
    w.writeheader();w.writerows(sorted(rows,key=lambda r:(r['sheet'],r['tile'])))
# Tile 51 has one failing pixel at the original position. Track it through all four sweeps.
i=6;case=cases[i];assert (case['sheet'],case['tile'])==(523,51)
x,y=368,80; tx,ty=case['tile']%20*32,case['tile']//20*32
local=(y-ty)*32+x-tx
sample={}
for k,name in enumerate(names):
    group=[r for r in coarse if r['index']==i and r['axis']==name]
    samples=[]
    for r in group:
        a=r['sheet'];native=(root/'coarse/native'/f'sheet-{a}.rgba').read_bytes()[4*(y*640+x)+3]
        web=[(root/'coarse'/f'{m}-{a}.alpha').read_bytes()[i*1024+local] for m in ['horizontal','vertical']]
        samples.append([r['step'],native,*web,label(r)])
    sample[name]=samples
assert all(r[-1] in ('H','?') for g in sample.values() for r in g)
(output/'observations.json').write_text(json.dumps(dict(localized=localized,
    tile51=dict(pixel=[x,y],columns=['step','nativeAlpha','horizontalAlpha','verticalAlpha','compatibleAxis'],sweeps=sample)),indent=2)+'\n')
