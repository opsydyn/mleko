"""Fill in the 720p and 1440p controls, keep the earlier 1080p and 4K recordings immutable."""
import subprocess,sys,json,os,hashlib
from pathlib import Path
here=Path(__file__).resolve().parent
out,pack,music,lib=map(Path,sys.argv[1:])
manifest=json.loads((out/'manifest.json').read_text())
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
assert sha(lib)==manifest['library'] and sha(out/'music.f32')==manifest['music']
assert subprocess.check_output([music/'reference','--version']).strip()==b'4.1.8'
sys.path.insert(0,str(here.parent/'mleko-display'))
from probes import after
source=after.replace('48768','48769').replace('&aa=display','')
env=dict(os.environ,MLEKO_TRACE='/dev/null',MLEKO_TEXTURE_DIR=str(here.parents[1]/'packages/mleko/assets'))
for index in [2,1,0,19,8,17]:
    row=manifest['cases'][index]
    assert sha(pack/row['name'])==row['sha256']
    for width in [1280,2560]:
        for engine in ['pm','authentic','before']:
            tag=out/f'{index:02}-{width}-{engine}'
            if tag.with_suffix('.rgb').exists(): continue
            native=engine=='pm'
            js=source if engine=='before' else source.replace('profile=enhanced','profile=authentic')
            args=[music/'reference',pack/row['name'],out/'music.f32',str(width),'480'] if native else ['node','--input-type=module','-',out,pack,str(index),str(width),'480']
            proc=subprocess.run(args,input=None if native else js.encode(),env=env,cwd=here,capture_output=True)
            tag.with_suffix('.log').write_bytes(proc.stderr)
            assert not proc.returncode and len(proc.stdout)==20736000,proc.stderr[-900:]
            tag.with_suffix('.rgb').write_bytes(proc.stdout)
            print(tag.name,round(sum(proc.stdout)/len(proc.stdout),3),flush=True)
