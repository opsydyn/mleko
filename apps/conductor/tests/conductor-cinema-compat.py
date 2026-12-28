"""Reopen the packaged take and exercise real Chromium VP8 and Blob fallback."""
import hashlib, json, shutil, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
expected=json.loads((evidence/'conductor-cinema-player.json').read_text())
html=(root/'dist/Carbon-Cinema.html').read_bytes()
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],requests=[],
            scope='VP9 and private filesystem access disabled in a test page. Real Chromium VP8, Blob and session import.')
assert report['playerSHA256']==expected['playerSHA256']
url='https://cinema.test/compat'
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    page=browser.new_page(offline=True,reduced_motion='no-preference')
    report['chromium']=browser.version
    page.on('pageerror',lambda e: report['errors'].append(str(e)[:180]))
    page.route(url,lambda r:r.fulfill(body=html,content_type='text/html'))
    page.on('request',lambda r: report['requests'].append(r.url[:100]) if r.url!=url and r.url.startswith('http') else None)
    page.add_init_script("""const supported=VideoEncoder.isConfigSupported.bind(VideoEncoder);
      VideoEncoder.isConfigSupported=c=>c.codec==='vp8'?supported(c):Promise.resolve({supported:false});
      Object.defineProperty(navigator.storage,'getDirectory',{value:undefined});
      Object.defineProperty(window,'showSaveFilePicker',{value:undefined});""")
    page.goto(url)
    wait,js=page.wait_for_function,page.evaluate
    wait('()=>window.mleko?.take && !mleko.take.read().busy && mleko.stage.last',timeout=65000)
    assert not page.locator('[data-trace-key="disk"]').is_visible()
    page.set_input_files('#takeFile',evidence/'ConductorCinemaRecorded.mleko-session')
    page.click('[data-take="confirm"] button')
    wait('!takeSession.open && !mleko.take.read().busy && mleko.take.read().film.ready',timeout=60000)
    assert js('mleko.source')==(evidence/'ConductorCinemaRecorded.mleko').read_text()
    wait('!document.getElementById("notice").textContent')
    with page.expect_download(timeout=160000) as job:
        page.click('[data-trace-key="movie"] button')
        wait('mleko.take.read().film.progress>=110 || !mleko.take.read().busy')
        page.mouse.move(1,1)
        page.screenshot(path=evidence/'ConductorCinemaRender.png',full_page=True)
        wait('!mleko.take.read().busy',timeout=150000)
        assert js('mleko.take.read().film.last'),js('mleko.take.read()')
    result=report['movie']=js('mleko.take.read().film.last')
    assert result['codec']=='vp8' and result['storage']=='blob'
    movie=job.value.path()
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-of','json',
      '-show_entries','stream=width,height,codec_name,avg_frame_rate,nb_read_frames:format=duration','-i',movie]))
    v,a=info['streams'][:2]
    assert (v['width'],v['height'],v['avg_frame_rate'],v['codec_name'])==(1920,1080,'60/1','vp8')
    assert int(v['nb_read_frames'])==expected['movie']['frames']==result['frames']
    assert a['codec_name']=='pcm_s24le'
    assert round(float(info['format']['duration'])*1e6)==expected['movie']['endUs']
    pcm=subprocess.check_output(['ffmpeg','-v','error','-i',movie,'-map','0:a','-c:a','copy','-f','s24le','pipe:1'])
    with page.expect_download() as wav:page.click('[data-take="wav"] button')
    assert pcm==wav.value.path().read_bytes()[44:]
    result['exactStereo']=True
    assert not report['errors'] and not report['requests'],report
    print(report)
(evidence/'conductor-cinema-compat.json').write_text(json.dumps(report,indent=2)+'\n')
