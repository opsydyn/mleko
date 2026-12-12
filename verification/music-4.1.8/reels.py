"""Build compact, synchronized review reels and verify both streams."""
from pathlib import Path
import subprocess, json, sys, hashlib

d, out = map(Path, sys.argv[1:])
out.mkdir(exist_ok=True)
report = json.loads((d/'measurements.json').read_text())
for width in [1920,3840]:
    target = out/f'{width}.mp4'
    command = ['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s','640x180',
               '-framerate','15','-i','pipe:0','-stream_loop','19','-f','f32le','-ar','48000',
               '-ac','2','-i',d/'music.f32','-c:v','libx264','-preset','fast','-crf','15',
               '-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',target]
    with subprocess.Popen(command,stdin=subprocess.PIPE) as ff:
        for row in report['rows']:
            if row['width']!=width:
                continue
            inputs=[]
            for engine in ['pm','web']:
                data=(d/f"{row['index']:02}-{width}-video-{engine}.rgb").read_bytes()
                assert hashlib.sha256(data).hexdigest()==row[engine]['hash']
                inputs.append(data)
            for j in range(0,len(data),960):
                ff.stdin.write(inputs[0][j:j+960]+inputs[1][j:j+960])
    assert ff.returncode==0
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',target]))['streams']
    assert [s['codec_type'] for s in streams]==['video','audio']
    assert int(streams[0]['nb_frames'])==2400
    assert all(abs(float(s['duration'])-160)<.05 for s in streams)
    print(target,target.stat().st_size,hashlib.sha256(target.read_bytes()).hexdigest())
