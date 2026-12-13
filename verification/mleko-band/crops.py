"""Compare the two 512×288 centre crops to the archived native-grid output."""
import subprocess,sys,json,hashlib
from pathlib import Path
out,previous=map(Path,sys.argv[1:])
pixels=bytearray()
records=[]
for index in (1,2,8):
    native=(previous/f'{index}-before.rgb').read_bytes()
    approved=(previous/f'{index}-after.rgb').read_bytes()
    pair=[(out/f'{index}-{label}.rgb').read_bytes() for label in ['before','after']]
    assert pair[0]==approved and len(native)==len(approved)==len(pair[1])==512*288*3
    def contrast(data):
        sums=[0,0]
        for i in range(3,len(data),3):
            if i%1536:
                sums[(i//3)%2]+=sum(abs(data[i+c]-data[i+c-3]) for c in range(3))
        return [sums[k]/(288*3*(255+k)) for k in (0,1)]
    records.append(dict(index=index,horizontal=[contrast(d) for d in [native,*pair]],hashes=[hashlib.sha256(d).hexdigest() for d in [native,*pair]],
                        mae=[sum(abs(a-b) for a,b in zip(native,d))/len(d) for d in pair]))
    for i in range(0,len(native),1536):
        for data in [native,*pair]:
            pixels.extend(data[i:i+1536])
subprocess.run(['ffmpeg','-v','error','-n','-f','rawvideo','-s','1536x864','-pix_fmt','rgb24','-i','pipe:0','-frames:v','1',out/'crops.png'],input=pixels,check=True)
(out/'crops.json').write_text(json.dumps(records,indent=2)+'\n')
