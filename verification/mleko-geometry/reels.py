"""Build a local side-by-side reel. Validate raw frames before lossy encoding."""
from pathlib import Path
import subprocess
import sys
import json
import hashlib

root, candidate, out = [Path(arg).resolve() for arg in sys.argv[1:]]
out.mkdir(exist_ok=True)
a = json.loads((candidate/'study.json').read_text())
rows = []
score = candidate/'music.f32'
assert hashlib.sha256(score.read_bytes()).hexdigest() == a['manifest']['music']
for width in (3840,):
    movie = out/f'{width}.mp4'
    args = ['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s','640x180',
            '-framerate','15','-i','pipe:0','-stream_loop','19','-f','f32le','-ar','48000',
            '-ac','2','-i',score,'-c:v','libx264','-crf','15','-preset','fast',
            '-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',movie]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as ff:
        for i in range(20):
            samples = []
            row, = [r for r in a['rows'] if r['width']==width and r['index']==i]
            rows.append(dict(name=row['name'].split('/')[-1][:-5],width=width,index=i,
                             ms=[row[k]['p95'] for k in ['before','after']],
                             light=[row[k]['brightness'] for k in ['reference','geometry']],
                             dark=[row[k]['dark'] for k in ['reference','geometry']]))
            for file,key in [(root/f'{i:02}-{width}-after.rgb','reference'),(candidate/f'{i:02}-{width}.rgb','geometry')]:
                data = file.read_bytes()
                assert len(data)==120*320*180*3 and hashlib.sha256(data).hexdigest()==row[key]['hash']
                samples.append(data)
            for pos in range(0,len(data),960):
                ff.stdin.write(b''.join(d[pos:pos+960] for d in samples))
    assert ff.returncode==0
    streams = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',movie]))['streams']
    assert [s['codec_type'] for s in streams]==['video','audio']
    assert int(streams[0]['nb_frames'])==2400 and all(abs(float(s['duration'])-160)<.05 for s in streams)
    print(width,hashlib.sha256(movie.read_bytes()).hexdigest())
template = Path(__file__).with_name('viewer.html').read_text()
(out/'index.html').write_text(template.replace("DATA", json.dumps(rows).replace("</","<\\/")))
