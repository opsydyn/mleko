from pathlib import Path
import json,sys
d=Path(sys.argv[1])
def compare(a,b):
    a=a.read_bytes();b=b.read_bytes()
    assert len(a)==len(b)==640*400*4
    peak=count=total=alpha=0;loc=[]
    for i in range(0,len(a),4):
        ds=[abs(a[i+c]-b[i+c]) for c in range(3)]
        peak=max(peak,max(ds));total+=sum(ds);alpha+=a[i+3]!=b[i+3]
        if max(ds)>16:
            count+=1
            if len(loc)<16:loc.append([i//4%640,i//2560,list(a[i:i+4]),list(b[i:i+4])])
    return dict(mae=total/768000,peak=peak,over16=count,unequalAlpha=alpha,firstPixels=loc)
result={'attachments':{},'display':{}}
for mode in ['original','matched','native-fill']:
    result['attachments'][mode]={k:compare(d/(mode+'-'+k+'.rgba'),d/'original'/(v+'.rgba')) for k,v in [('background','warp'),('texture','motion'),('fill','shape-fill'),('outline','shape-0')]}
for f in sorted(d.glob('*-scores.json')):result['display'][f.name[:-12]]=json.loads(f.read_text())
print(json.dumps(result,indent=2))
