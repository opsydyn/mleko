"""Stack lossless native centre crops in chapter order. Earlier Enhanced is on the left."""
import subprocess,sys
from pathlib import Path
out=Path(sys.argv[1])
pixels=bytearray()
for index in (1,2,8):
    pair=[(out/f'{index}-{label}.rgb').read_bytes() for label in ['before','after']]
    assert all(len(x)==512*288*3 for x in pair)
    for i in range(0,len(pair[0]),1536):
        for data in pair:
            pixels.extend(data[i:i+1536])
subprocess.run(['ffmpeg','-v','error','-n','-f','rawvideo','-s','1024x864','-pix_fmt','rgb24','-i','pipe:0','-frames:v','1',out/'crops.png'],input=pixels,check=True)
