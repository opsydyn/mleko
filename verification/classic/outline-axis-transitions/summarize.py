"""Report each native switch and test the frozen arithmetic against hardware readbacks."""
import csv
import itertools
import json
import math
from pathlib import Path
import struct
import sys

root, output = map(Path, sys.argv[1:])
rows = json.loads((root / 'rows.json').read_text())
f32 = lambda x: struct.unpack('<f',struct.pack('<f',x))[0]
def viewport_axis(v):
    coords = [math.floor(f32(f32(t*n)+n)*256+0.5) for t,n in zip(v,[320,200,320,200])]
    return 'horizontal' if abs(coords[2]-coords[0]) >= abs(coords[3]-coords[1]) else 'vertical'

totals = {}
counterexamples = []
for split in ['trace','holdout']:
    selected = [r for r in rows if r['split']==split]
    totals[split] = {'rows':len(selected),'methods':{}}
    for m in ['production','candidate','revised','staged','cpu','betterAxis']:
        scores=[]
        wrong=0
        for r in selected:
            best=min(r['horizontal'],r['vertical'])
            score = best if m=='betterAxis' else r[viewport_axis(r['v'])] if m=='cpu' else r[m]
            scores.append(score)
            if best[0]==0 and score[0]>0:
                wrong+=1
                if m=='staged' and split=='holdout':
                    counterexamples.append(dict(sheet=r['sheet'],tile=r['index'],vertices=r['v'],
                                                predicted=viewport_axis(r['v']),observedPeak=score[2],
                                                alternativePeak=best[2]))
        totals[split]['methods'][m] = dict(outliers=sum(s[0] for s in scores),
            sumAbsoluteError=sum(s[1] for s in scores),peak=max(s[2] for s in scores),wrongDecisions=wrong)
    totals[split]['indeterminate']=sum((r['horizontal'][0]==0)==(r['vertical'][0]==0) for r in selected)
(output/'scores.json').write_text(json.dumps(dict(totals=totals,counterexamples=counterexamples),indent=2)+'\n')
with (output/'transition-runs.csv').open('w') as f:
    w=csv.writer(f,lineterminator='\n')
    w.writerow(['original_sheet','translation_axis','first_inclusive_step','last_inclusive_step',
                'native_axis','start_x','start_y','end_x','end_y'])
    for i,original in enumerate([9,12,14]):
        for axis in ['x','y']:
            group=[r for r in rows if r['split']=='trace' and r['index']==i and r['axis']==axis]
            def decision(r):
                assert (r['horizontal'][0]==0)!=(r['vertical'][0]==0)
                return 'H' if r['horizontal'][0]==0 else 'V'
            for label,run in itertools.groupby(group,decision):
                interval=list(run)
                w.writerow([original,axis,interval[0]['step'],interval[-1]['step'],label,*interval[0]['v']])
