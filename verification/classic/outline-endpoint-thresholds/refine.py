"""Bisect native switches in float32 space. Recheck both sides with real GPU controls separately."""
import json
import struct
import subprocess
import sys
from pathlib import Path
from fixtures import cases, names, sheet, write, f32

root=Path(sys.argv[1]).resolve()
runner=Path(sys.argv[2]).resolve()
coarse=root/'coarse'
rows=json.loads((coarse/'rows.json').read_text())

def ordered(v):
    bits,=struct.unpack('<I',struct.pack('<f',v))
    return bits ^ (0xffffffff if bits>>31 else 0x80000000)
def vertex(i):
    bits=i ^ (0x80000000 if i>>31 else 0xffffffff)
    return struct.unpack('<f',struct.pack('<I',bits))[0]
def compatible(r):
    h,v=r['horizontal'][0]==0,r['vertical'][0]==0
    return ('H' if h else 'V') if h!=v else '?'
def predicted(v):
    p=[int(f32(f32(a*n)+n)*256+.5) for a,n in zip(v,[320,200,320,200])]
    return 'H' if abs(p[2]-p[0])>=abs(p[3]-p[1]) else 'V'
def tile(b,i):
    x,y=cases[i]['vertices'][:2]
    x=int((1+x)*320)//32*32
    y=int((1-y)*200)//32*32
    return b''.join(b[4*((y+j)*640+x)+3:4*((y+j)*640+x+32):4] for j in range(32))
brackets={}
anchors={}
for k,name in enumerate(names):
    for i,case in enumerate(cases):
        rs=[r for r in rows if r['axis']==name and r['index']==i]
        switches=[(a,b) for a,b in zip(rs,rs[1:]) if {compatible(a),compatible(b)}=={'H','V'}]
        if not switches:continue
        assert len(switches)==1
        a,b=switches[0]
        ends=[ordered(r['v'][k]) for r in [a,b]]
        brackets[k,i]=dict(lo=ends[0],hi=ends[1],left=compatible(a),right=compatible(b))
        anchors[k,i]=[tile((coarse/'native'/f"sheet-{r['sheet']}.rgba").read_bytes(),i) for r in (a,b)]
        def model_at(j):
            v=case['vertices'].copy();v[k]=vertex(j)
            return predicted(v)
        lo,hi=[ordered(r['v'][k]) for r in [rs[0],rs[-1]]]
        assert model_at(lo)==compatible(a) and model_at(hi)==compatible(b)
        while hi-lo>1:
            mid=(lo+hi)//2
            if model_at(mid)==compatible(a):lo=mid
            else:hi=mid
        brackets[k,i]['predHi']=hi

def values(k,label):
    return [vertex(label(brackets[k,i])) if (k,i) in brackets else c['vertices'][k] for i,c in enumerate(cases)]
scratch=root/'bisect'
iterations=0
while any(b['hi']-b['lo']>1 for b in brackets.values()):
    write(scratch,[sheet(k,0,values(k,lambda b:(b['lo']+b['hi'])//2)) for k in range(4)])
    subprocess.run([str(runner),str(scratch)],check=True)
    for k in range(4):
        image=(scratch/'native'/f'sheet-{k}.rgba').read_bytes()
        for i in range(9):
            if (k,i) not in brackets:continue
            b=brackets[k,i];mid=(b['lo']+b['hi'])//2
            if mid==b['lo']:continue
            pixels=tile(image,i)
            ds=[sum(abs(x-y) for x,y in zip(pixels,t)) for t in anchors[k,i]]
            assert ds[0]!=ds[1]
            b['lo' if ds[0]<ds[1] else 'hi']=mid
    iterations+=1
fine=root/'fine'
write(fine,[sheet(k,j,values(k,lambda b:b[key])) for k in range(4) for j,key in enumerate(['lo','hi','predHi'])])
(fine/'brackets.json').write_text(json.dumps([dict(case=i,component=k,lo=vertex(b['lo']),hi=vertex(b['hi']),predHi=vertex(b['predHi']),left=b['left'],right=b['right'],ulpDelta=b['hi']-b['predHi']) for (k,i),b in brackets.items()],indent=2))
print('Adjacent float32 brackets:',len(brackets),'in',iterations,'native bisection rounds')
