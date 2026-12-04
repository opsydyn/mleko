"""Score both sides of each boundary, independent placements and the endpoint pixel."""
import csv
import json
from collections import defaultdict
from pathlib import Path
import sys

root, output=map(Path,sys.argv[1:3])
sheets=json.loads((root/'fixtures.json').read_text())
modes=['production','staged','exact','oneRound','extraBit']
boundary=defaultdict(dict)
fresh=defaultdict(lambda:dict(rows=0,wrongAxis=0,outliers=0,peak=0))
examples={}
center=[]
for j,sheet in enumerate(sheets):
    native=(root/'native'/f'sheet-{j}.rgba').read_bytes()[3::4]
    images={m:(root/f'{m}-{j}.alpha').read_bytes() for m in ['horizontal','vertical',*modes]}
    assert images['exact']==(root/f'oracle-{j}.alpha').read_bytes()
    for i,v in enumerate(sheet['rows']):
        x=int((1+v[0])*320)//32*32
        y=int((1-v[1])*200)//32*32
        tile=b''.join(native[(y+k)*640+x:(y+k)*640+x+32] for k in range(32))
        web={m:b[i*1024:(i+1)*1024] for m,b in images.items()}
        def errors(b):
            ds=[abs(k-l) for k,l in zip(tile,b,strict=True)]
            return sum(d>16 for d in ds),max(ds)
        scores={m:errors(b) for m,b in web.items()}
        best=min(scores['horizontal'],scores['vertical'])
        if sheet['split']=='boundary':
            orig,t,axis=sheet['labels'][i]
            assert scores[{'H':'horizontal','V':'vertical'}[axis]][0]==0
            assert scores[{'H':'vertical','V':'horizontal'}[axis]][0]>0
            boundary[orig,t,sheet['component']][sheet['side']]={m:scores[m][1] for m in modes}
        elif sheet['split']=='fresh':
            for m in [*modes,'betterAxis']:
                out,peak=best if m=='betterAxis' else scores[m]
                stat=fresh[m];stat['rows']+=1;stat['outliers']+=out;stat['peak']=max(peak,stat['peak'])
                if out and best[0]==0:
                    stat['wrongAxis']+=1
                    if m not in examples:
                        examples[m]=dict(sheet=j,tile=i,vertices=v,peak=peak,alternatePeak=best[1])
        else:
            for m in ['paddedH','paddedV']:
                web[m]=(root/f'{m}-{j}.alpha').read_bytes()
            p=(80-y)*32+368-x
            center.append(dict(control=sheet.get('name','sweep'),offset=sheet.get('offset',''),
                distance=sheet.get('distance',''),native=tile[p],**{m:b[p] for m,b in web.items()}))
totals={m:sum(max(r[side][m] for side in ['nativeLo','nativeHi'])<=16 for r in boundary.values()) for m in modes}
assert len(boundary)==32
result=dict(boundariesMatched=totals,boundaryDetails=[dict(sheet=s,tile=t,component=k,**r) for (s,t,k),r in boundary.items()],
            fresh=fresh,firstFailures=examples)
(output/'scores.json').write_text(json.dumps(result,indent=2)+'\n')
with (output/'endpoint.csv').open('w') as f:
    writer=csv.DictWriter(f,fieldnames=list(center[0]),lineterminator='\n')
    writer.writeheader();writer.writerows(center)
