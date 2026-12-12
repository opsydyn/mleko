"""Build two local four-way reels. Validate raw frames before lossy encoding."""
from pathlib import Path
import subprocess
import sys
import json
import hashlib

root, bounded, out = [Path(arg).resolve() for arg in sys.argv[1:]]
out.mkdir(exist_ok=True)
a, b = [json.loads((root/mode/'measurements.json').read_text()) for mode in ('authentic','enhanced')]
c = json.loads((bounded/'measurements.json').read_text())
assert a['manifest'] == b['manifest'] == c['manifest']
score = root/'authentic/music.f32'
assert hashlib.sha256(score.read_bytes()).hexdigest() == a['manifest']['music']
for width in (1920,3840):
    movie = out/f'{width}.mp4'
    args = ['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s','1280x180',
            '-framerate','15','-i','pipe:0','-stream_loop','19','-f','f32le','-ar','48000',
            '-ac','2','-i',score,'-c:v','libx264','-crf','15','-preset','fast',
            '-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',movie]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as ff:
        for i in range(20):
            samples = []
            for folder,engine,report in [(root/'authentic','pm',a),(root/'authentic','web',a),(root/'enhanced','web',b),(bounded,'web',c)]:
                data = (folder/f'{i:02}-{width}-video-{engine}.rgb').read_bytes()
                row, = [r for r in report['rows'] if r['width']==width and r['index']==i]
                assert len(data)==120*320*180*3 and hashlib.sha256(data).hexdigest()==row[engine]['hash']
                samples.append(data)
            for pos in range(0,len(data),960):
                ff.stdin.write(b''.join(d[pos:pos+960] for d in samples))
    assert ff.returncode==0
    streams = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',movie]))['streams']
    assert [s['codec_type'] for s in streams]==['video','audio']
    assert int(streams[0]['nb_frames'])==2400 and all(abs(float(s['duration'])-160)<.05 for s in streams)
    print(width,hashlib.sha256(movie.read_bytes()).hexdigest())
rows = []
for left,right,new in zip(a["rows"],b["rows"],c["rows"]):
    assert (left['index'], left['width']) == (right['index'],right['width']) == (new['index'],new['width'])
    columns = [left['pm'],left['web'],right['web'],new['web']]
    rows.append(dict(name=left['name'].split('/')[-1][:-5],width=left['width'],index=left['index'],
                     ms=[c['p95'] for c in columns],light=[c['brightness'] for c in columns],
                     dark=[x['dark'] for x in columns]))
template = Path(__file__).with_name('viewer.html').read_text()
(out/'index.html').write_text(template.replace("DATA", json.dumps(rows).replace("</","<\\/")))
