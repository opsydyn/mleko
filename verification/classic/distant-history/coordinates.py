import os,subprocess,json
from pathlib import Path
import sys
reference, original, d = map(Path, sys.argv[1:])
source=original.read_bytes()
out=d/'coords';out.mkdir(exist_ok=True);cases=[]
for name,term in {
'orig':'float3(frac(uv_orig*32768+.33),0)', 'uv':'float3(frac(uv*32768+.33),0)',
'mixed':'float3(frac(d*32768+.33),0)', 'greenUV':'float3(frac(uv_y*32768+.33),0)',
'mainY':'frac(GetPixel(uv_y).y*255+.2)', 'blurY':'frac(GetBlur1(uv).y*255+.2)',
'origX':'frac(GetPixel(uv_orig).x*255+.2)', 'noiseR':'frac((rand.x+.5)*255+.2)',
}.items():
 target=out/name;target.mkdir(exist_ok=True);f=target/(name+'.milk')
 f.write_bytes(source.replace(b'warp_22=`}',b'warp_22=`if(q32>0){ret='+term.encode()+b';}}')+b'\nper_frame_27=q32=equal(frame,1);\n')
 with (target/'log').open('w') as fp: subprocess.run([reference.resolve(),f,target],env=dict(os.environ,DISTANT_TRACE=str(target),MLEKO_TRACE=str(target/'signals'),MLEKO_TEXTURE_DIR=str(Path('packages/mleko/assets').resolve())),stdout=fp,stderr=fp,check=True)
 assert (target/'1-warpRaw.rgba').read_bytes()==(d/'native/1-warpRaw.rgba').read_bytes()
 assert (target/'2-incoming.rgba').read_bytes()==(d/'native/2-incoming.rgba').read_bytes()
 assert (target/'2-warpRaw.rgba').read_bytes()!=(d/'native/2-warpRaw.rgba').read_bytes()
 cases.append(dict(i=name,file=str(f),frames=[2],levels=[1],ref=str(target)))
(out/'cases.json').write_text(json.dumps(cases))
