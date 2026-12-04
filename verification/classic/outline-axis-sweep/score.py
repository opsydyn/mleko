"""Fit on calibration only, then challenge the frozen winner on the disjoint rotations."""
import collections
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

root=Path(sys.argv[1])
f32=lambda x:struct.unpack('<f',struct.pack('<f',x))[0]
sheets=json.loads((root/'fixtures.json').read_text())
def cell(image,i):
    x=i%20*32
    y=i//20*32
    return b''.join(image[(y+j)*640+x:(y+j)*640+x+32] for j in range(32))
def errors(a,b):
    d=[abs(x-y) for x,y in zip(a,b)]
    return [sum(v>16 for v in d),sum(d),max(d)]
def axis_options(v):
    ax,ay,bx,by=v
    def deltas(x,y,u,w):return abs(u-x),abs(w-y)
    yield 'shipping-f32',abs(f32(f32(bx-ax)*640)),abs(f32(f32(by-ay)*400))
    yield 'raw',abs((bx-ax)*320),abs((by-ay)*200)
    window=[(1+ax)*320,(1-ay)*200,(1+bx)*320,(1-by)*200]
    yield 'window-f32',*deltas(*map(f32,window))
    yield 'viewport-mul-add',*deltas(f32(f32(ax*320)+320),f32(200-f32(ay*200)),f32(f32(bx*320)+320),f32(200-f32(by*200)))
    for bits in [4,8,12]:
        for label,fn in [('nearest',round),('floor',math.floor)]:
            yield f'grid{bits}-{label}',*deltas(*(fn(x*(1<<bits)) for x in window))
def predicts(v):
    for name,dx,dy in axis_options(v):
        for tie,h in [('H',True),('V',False),('right',v[2]>v[0]),('rising',v[3]>v[1]),('positive-slope',(v[2]>v[0])==(v[3]>v[1]))]:
            yield name+'-tie-'+tie,dx>dy or (dx==dy and h)
def scores(split):
    acc=collections.defaultdict(lambda:[0,0,0])
    decisive=0;ambiguous=0;lines=0;unresolved=0;examples=[];digest=hashlib.sha256()
    def record(name,m):
        counters=acc[name];counters[0]+=m[0];counters[1]+=m[1];counters[2]=max(counters[2],m[2])
    for j,sheet in enumerate(sheets):
        if sheet['split']!=split:continue
        n=(root/'native'/f'sheet-{j}.rgba').read_bytes()[3::4]
        digest.update(n)
        images=[(root/f'{name}-{j}.alpha').read_bytes() for name in ['horizontal','vertical','production','candidate']]
        for i,v in enumerate(sheet['rows']):
            lines+=1
            obs=cell(n,i)
            h,w,baseline,gpu=[errors(cell(img,i),obs) for img in images]
            record('production',baseline);record('candidate-wgsl',gpu)
            best=min(h,w);record('best-of-two',best)
            if best[0]:unresolved+=1
            if (h[0]==0)!=(w[0]==0):decisive+=1
            else:ambiguous+=1
            for name,choose_h in predicts(v):
                record(name,h if choose_h else w)
            examples.append((j,i,v,h,w,gpu))
    return dict(segments=lines,identifiable=decisive,unresolved=unresolved,nativeAlphaDigest=digest.hexdigest(),scores=acc),examples
train,_=scores('calibration')
candidates=[k for k in train['scores'] if k not in ('production','best-of-two','candidate-wgsl')]
winner=min(candidates,key=lambda k:(train['scores'][k],candidates.index(k)))
valid,rows=scores('validation')
def counterexamples(rows):
    bad=[]
    for j,i,v,h,w,gpu in rows:
        choice=dict(predicts(v))[winner]
        selected,other=(h,w) if choice else (w,h)
        if selected[0] and not other[0]:bad.append(dict(sheet=j,tile=i,vertices=v,predicted='horizontal' if choice else 'vertical',selected=selected,alternate=other))
    return bad
wrong=counterexamples(rows)
actualWrong=[dict(sheet=j,tile=i,vertices=v,measured=gpu,horizontal=h,vertical=w) for j,i,v,h,w,gpu in rows if gpu[0] and min(h[0],w[0])==0]
print(json.dumps(dict(winner=winner,calibration=train,validation=valid,wrongHeldOut=len(wrong),wgslWrongHeldOut=len(actualWrong),wgslCounterexamples=actualWrong[:8],counterexamples=wrong[:8]),indent=2))
