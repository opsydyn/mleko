from probe import *
import subprocess, json
out,pack=map(Path,sys.argv[1:3])
def run(js,index,width,count):
    proc=subprocess.run(['node','--input-type=module','-',out,pack,str(index),str(width),str(count)],input=js.encode(),cwd=here,capture_output=True)
    assert not proc.returncode, proc.stderr[-1300:]
    meta=json.loads(proc.stderr)
    assert not meta['fallback'] and meta['blocks']==count
    return proc.stdout,meta
if __name__=='__main__':
    for i in focus+[n for n in range(20) if n not in focus]:
        for w in widths(i):
            tag=out/f'{i:02}-{w}-after'
            if tag.with_suffix('.rgb').exists(): continue
            data,meta=run(candidate,i,w,480)
            assert len(data)==20736000
            tag.with_suffix('.log').write_text(json.dumps(meta))
            tag.with_suffix('.rgb').write_bytes(data)
            print(tag.name,round(sum(data)/len(data),4),flush=True)
