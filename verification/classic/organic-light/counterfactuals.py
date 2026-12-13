import json,os,subprocess,hashlib
from pathlib import Path
import sys
source, reference, d = map(Path, sys.argv[1:])
src = source.read_bytes()
rows=[]
for k,change,view in [
('post','original','uv3*.25+.5'),('post-drop','drop','uv3*.25+.5'),('post-zero','zero','uv3*.25+.5'),
('final-drop','drop','ret'),('final-zero','zero','ret'),('final-explicit','explicit','ret'),
('original-again','original','ret'),('cosalone','cos','ret'),('before','before','ret')]:
 out=d/k;out.mkdir(exist_ok=True);f=out/(k+'.milk')
 b=src.replace(b'comp_42=`}',('comp_42=`ret='+view+';}').encode())
 if change=='drop':b=b.replace(b'.4 * cos(42*uv3) + 64*dz',b'64*dz')
 if change=='zero':b=b.replace(b'cos(42*uv3)',b'cos(42*float2(0,0))')
 if change=='explicit':b=b.replace(b'uv3 = .4',b'uv3=0;uv3 = .4')
 if change in ('cos','before'):
  b=b.replace(b'uv3 = .4',b'float2 pre=uv3;uv3 = .4').replace(b'comp_42=`ret=ret;}',b'comp_42=`ret.xy='+ (b'cos(42*pre)' if change=='cos' else b'pre*.25+.5') +b';ret.z=0;}')
 f.write_bytes(b)
 env=dict(os.environ,COMPOSITE_CAP=str(out),COMPOSITE_LEVELS='0',MLEKO_TEXTURE_DIR=str(Path('packages/mleko/assets').resolve()),MLEKO_TRACE=str(out/'signals'))
 with (out/'native.log').open('w') as fp:subprocess.run([reference.resolve(),f,out],env=env,stdout=fp,stderr=fp,check=True)
 assert (out/'1-main.rgba').read_bytes()==(d/'first/1-main.rgba').read_bytes()
 rows.append(dict(i=k,file=str(f),ref=str(out),frames=[1],levels=[]))
 p=(out/'1.ppm').read_bytes().split(b'255\n',1)[1]; print(k,list(p[3*128320:3*128320+3]),hashlib.sha256(p).hexdigest()[:16],flush=True)
(d/'variants.json').write_text(json.dumps(rows))
