"""Offline sensitivity check on recorded pixels, not additional GPU renders."""
from pathlib import Path
import json,sys
out,old=map(Path,sys.argv[1:])
def metrics(native,image,width):
    differences=[abs(x-y) for i,(x,y) in enumerate(zip(image[3:],image)) if (i+3)%(width*3)>=3]
    return dict(contrast=sum(differences)/len(differences),
                peaks=sum(max(image[i:i+3])==255 for i in range(0,len(image),3)),
                error=sum(abs(x-y) for x,y in zip(native,image))/len(image))
rows=[]
for index in (1,2,8):
    native=(old/f'{index}-before.rgb').read_bytes()
    before,after=[(out/f'{index}-{label}.rgb').read_bytes() for label in ['before','after']]
    assert len(before)==len(after)==len(native)==512*288*3
    assert before==(old/f'{index}-after.rgb').read_bytes()
    reference=metrics(native,native,512)
    print(index+1,'native',reference)
    for mix in (0,.25,.5,.75,1):
        image=bytes(round(x+(y-x)*mix) for x,y in zip(before,after))
        measured=metrics(native,image,512)
        print(index+1,mix,measured,flush=True)
        rows.append(dict(index=index,mix=mix,native=reference,measured=measured))
(out/'strength.json').write_text(json.dumps(rows,indent=2)+'\n')
