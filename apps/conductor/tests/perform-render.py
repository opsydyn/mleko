"""Compare the public movies before and after a pass correction, including PCM."""
from pathlib import Path
import tempfile, hashlib, subprocess, json, shutil, math, wave
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'dist/Carbon-Live.html').read_bytes()
url = 'https://perform.test/correction'
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],network=[])
with tempfile.TemporaryDirectory() as work, sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which("chromium"), args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1440,height=900))
    page.route(url,lambda r:r.fulfill(body=html,content_type='text/html'))
    page.on('pageerror',lambda e:report['errors'].append(str(e)))
    page.on('request',lambda r:report['network'].append(r.url) if r.url.startswith('http') and r.url!=url else None)
    js,wait = page.evaluate,page.wait_for_function
    page.goto(url)
    wait("()=>window.mleko?.desk && !mleko.take.read().busy && mleko.stage.last && mleko.take.read().safety.available!=null",timeout=60000)
    js("mleko.performance.act('length',0,2);mleko.performance.act('loop',0)")
    assert js("mleko.performance.read().decks[0].loop")
    page.click('[data-take=record] button')
    wait("mleko.take.read().status==='recording'")
    js("mleko.transport.play(0)")
    wait("mleko.take.read().seconds>=3.8")
    page.click('[data-take=stop] button')
    wait("mleko.take.read().status==='ready' && !mleko.take.read().busy",timeout=60000)
    js("mleko.transport.pause()")
    page.click('[data-desk-key=compose] button')
    state = js('mleko.take.read()')
    assert state['film']['live']['status']=='ready',state
    passes = report['passes'] = js('mleko.trace.passes.list()')
    assert len(passes)>=3
    target = passes[1]
    rate,frames = state['sampleRate'],state['frames']
    count = math.ceil(frames*60/rate)
    def export(selector,name):
        with page.expect_download(timeout=120000) as event:
            page.click(selector,timeout=10000)
        file=Path(work)/name
        event.value.save_as(file)
        return file
    wav=export('[data-take=wav] button','print.wav')
    with wave.open(str(wav)) as f:
        pcm=f.readframes(frames)
        assert any(pcm) and len(pcm)==frames*6
    report['pcmSHA256']=hashlib.sha256(pcm).hexdigest()
    def movie(name):
        p=export('[data-trace-key=movie] button',name+'.mkv')
        cmd=['ffmpeg','-v','error','-xerror','-i',p]
        assert subprocess.check_output(cmd+['-map','0:a','-c:a','copy','-f','s24le','-'])==pcm
        v=subprocess.check_output(cmd+['-map','0:v','-vf','scale=96:54:flags=area','-pix_fmt','gray',
            '-fps_mode','passthrough','-f','rawvideo','-'])
        assert len(v)==count*96*54
        return v
    original=movie('original')
    for key in ['ring.opacity','silk.opacity','backdrop.q13']:
        js('args=>mleko.trace.passes.put(1,args[0],args[1],0)',[target['start'],key])
    assert not js("mleko.take.read().film.live?.status==='ready'")
    edited=movie('edited')
    errors=[[],[],[]]
    size=96*54
    for i in range(count):
        at=i*rate//60
        part=0 if at<target['start'] else 1 if at<target['end'] else 2
        k=i*size
        errors[part].append(sum(abs(a-b) for a,b in zip(original[k:k+size],edited[k:k+size]))/size)
    # Lossy inter-frame compression and live vs offline rendering can
    # affect neighbouring frames. Compare the three regions separately.
    means=report['meanLumaChanges']=[round(sum(x)/len(x),4) for x in errors]
    report.update(frames=count,regionFrames=[len(x) for x in errors],exactStereo=True)
    print(report)
    assert means[1] > 1 and means[1] > max(means[0],means[2])*2
    assert not report['errors'] and not report['network']
    (root/'evidence/perform-render.json').write_text(json.dumps(report,indent=2)+'\n')
