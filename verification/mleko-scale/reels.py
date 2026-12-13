"""Make local four-way review reels from verified RGB streams."""
from pathlib import Path
import json,subprocess,hashlib,sys
here=Path(__file__).resolve().parent
root,native,blur,out=map(Path,sys.argv[1:])
out.mkdir(exist_ok=True)
report=json.loads((root/'after.json').read_text())
score=root/'music.f32'
sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(score.read_bytes())==report['manifest']['music']
rows=[]
for width in (1280,1920,2560,3840):
    movie=out/f'{width}.mp4'
    cases=[r for r in report['rows'] if r['width']==width]
    args=['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s','640x360',
          '-framerate','15','-i','pipe:0','-stream_loop',str(len(cases)-1),'-f','f32le','-ar','48000',
          '-ac','2','-i',score,'-c:v','libx264','-crf','14','-preset','fast','-pix_fmt','yuv420p',
          '-c:a','aac','-b:a','192k','-movflags','+faststart',movie]
    with subprocess.Popen(args,stdin=subprocess.PIPE) as ff:
        for r in cases:
            key=f"{r['index']:02}-{width}"
            engines=['pm','authentic','before','after']
            files=[root/f'{key}-{e}.rgb' for e in engines]
            if width in (1920,3840):
                files[:3]=[native/f'{key}-video-pm.rgb',native/f'{key}-video-web.rgb',blur/f'{key}-video-web.rgb']
            data=[f.read_bytes() for f in files]
            assert all(sha(d)==r[e]['hash'] for d,e in zip(data,engines))
            rows.append(dict(index=r['index'],width=width,name=r['name'].split('/')[-1][:-5],
                             light=[r[e]['brightness'] for e in engines],dark=[r[e]['dark'] for e in engines]))
            for frame in range(120):
                start=frame*172800
                ff.stdin.write(b''.join(d[pos:pos+960] for pair in [data[:2],data[2:]]
                                        for pos in range(start,start+172800,960) for d in pair))
    assert ff.returncode==0
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',movie]))['streams']
    assert [s['codec_type'] for s in streams]==['video','audio']
    assert int(streams[0]['nb_frames'])==len(cases)*120
    assert all(abs(float(s['duration'])-8*len(cases))<.05 for s in streams)
    print(width,len(cases),sha(movie.read_bytes()),flush=True)
(out/'index.html').write_text((here/'viewer.html').read_text().replace('DATA',json.dumps(rows).replace('</','<\\/')))
