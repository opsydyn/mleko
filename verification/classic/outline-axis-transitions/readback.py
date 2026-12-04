"""Measure forced-axis and candidate errors against each native 32-pixel tile."""
from pathlib import Path
import json
import sys

root = Path(sys.argv[1])
out = []
for i,sheet in enumerate(json.loads((root/'fixtures.json').read_text())):
    native = (root/'native'/f'sheet-{i}.rgba').read_bytes()[3::4]
    images = {k:(root/f'{k}-{i}.alpha').read_bytes() for k in ['horizontal','vertical','candidate','production','revised','split']}
    for j,v in enumerate(sheet['rows']):
        x=int((1+v[0])*320)//32*32
        y=int((1-v[1])*200)//32*32
        pixels=b''.join(native[(y+k)*640+x:(y+k)*640+x+32] for k in range(32))
        row = dict(sheet=i,index=j,v=v,split=sheet['split'])
        if 'step' in sheet: row.update(step=sheet['step'],axis=sheet['axis'])
        for k,b in images.items():
            diff=[abs(a-p) for a,p in zip(b[1024*j:1024*(j+1)],pixels,strict=True)]
            row['staged' if k=='split' else k]=[sum(d>16 for d in diff),sum(diff),max(diff)]
        out.append(row)
(root/'rows.json').write_text(json.dumps(out))
