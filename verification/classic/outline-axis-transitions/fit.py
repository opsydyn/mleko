"""Explore viewport arithmetic on the original traces only."""
import json,math,struct,sys
from pathlib import Path
d=Path(sys.argv[1]); rows=[r for r in json.loads((d/'rows.json').read_text()) if r['split']=='trace']
f=lambda x:struct.unpack('f',struct.pack('f',x))[0]
def coords(a,n,sign,op):
    if op=='exact':return (1+sign*a)*n*256
    if op=='fma':return f((1+sign*a)*n)*256
    if op=='muladd':return f(n+f(sign*a*n))*256
    if op=='addmul':return f(f(1+sign*a)*n)*256
def make(c,scale,tie,bias):
    if scale: c=round(c*scale)/scale
    return round(c+bias) if tie=='even' else math.floor(c+0.5+bias)
axes={}
for axis,n in [('x',320),('y',200)]:
    s={}
    for sign in ([1,-1]):
     for op in ['exact','fma','muladd','addmul']:
      base=[(coords(r['v'][axis=='y'],n,sign,op),coords(r['v'][2+(axis=='y')],n,sign,op)) for r in rows]
      for scale in [0,8,16,32,64,128]:
       for tie in ['up','even']:
        for b in [0,-.03125,-.015625,-.0078125,.0078125,.015625,.03125]:
         pred=tuple(abs(make(a,scale,tie,b)-make(z,scale,tie,b)) for a,z in base)
         desc=(op,sign,scale,tie,b)
         if pred not in s:s[pred]=desc
    axes[axis]=s
good=[r['horizontal']<r['vertical'] for r in rows]
best=sorted((sum((a>=b)!=h for a,b,h in zip(x,y,good)),xd,yd) for x,xd in axes['x'].items() for y,yd in axes['y'].items())
print(len(axes['x']),len(axes['y']),best[:18])
