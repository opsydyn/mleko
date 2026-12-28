"""Exercise the standalone hardware, real master output and both forms of session recall."""
import hashlib
import io
import json
import math
from pathlib import Path
import shutil
import wave
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
out=root/'evidence'
out.mkdir(exist_ok=True)
html=(root/'dist/Carbon-Take.html').read_bytes()
example=(root/'Take.mleko').read_text()
url='https://conductor.test/take'
digest=lambda data:hashlib.sha256(data).hexdigest()
report=dict(playerSHA256=digest(html),errors=[],requests=[],widths=[])
def check_audio(raw,state):
    with wave.open(io.BytesIO(raw),'rb') as w:
        assert w.getnchannels()==2 and w.getsampwidth()==3 and w.getframerate()==state['sampleRate']
        n=w.getnframes()
        assert n==state['frames'] and n>state['sampleRate'] and len(raw)==44+6*n
        pcm=w.readframes(n)
    def rms(ch):
        return math.sqrt(sum((int.from_bytes(pcm[i:i+3],'little',signed=True)/8388608)**2 for i in range(ch*3,len(pcm),6*11))/(n/11))
    sizes=[rms(ch) for ch in range(2)]
    assert min(sizes)>.005 and max(sizes)<.9,sizes
    return dict(sampleRate=state['sampleRate'],frames=n,rms=sizes,bytes=len(raw),mode=state['mode'],bits=24)

with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    def new_page():
        p=browser.new_page(offline=True,viewport={'width':1512,'height':982},has_touch=True,reduced_motion='reduce')
        p.on('pageerror',lambda err:report['errors'].append(str(err.stack or err)))
        p.on('request',lambda req:report['requests'].append(req.url[:80]) if req.url.startswith('http') and req.url!=url else None)
        p.route(url,lambda r:r.fulfill(body=html,content_type='text/html; charset=utf-8'))
        p.goto(url)
        return p
    page=new_page()
    ready="()=>window.mleko?.take && !mleko.take.read().busy && mleko.take.read().storage && document.querySelector('#takeRack')"
    def key(name):
        return page.locator('[data-take="'+name+'"] button')
    def cue(i,name):
        return page.locator('#deck'+str(i)+' [data-cue="'+name+'"] button')
    def read():
        return page.evaluate('mleko.take.read()')
    def download(name):
        with page.expect_download() as saved:key(name).click()
        return saved.value.path().read_bytes()
    def setup():
        return page.evaluate("""()=>{
          const m=mleko,t=m.transport;
          return {source:m.source,volume:t.volume,manual:document.getElementById('mix').value,
            reduced:document.getElementById('motion').getAttribute('aria-pressed'),
            decks:[0,1].map(i=>({name:m.deck(i).name,...t.state(i)}))};
        }""")
    page.wait_for_function(ready,timeout=60000)
    assert not read()['slot'] and not read()['hasTake']
    expect(key('play')).to_be_disabled()
    # Live playback on the two built-in recordings. The hardware display
    # animates, but WAV sample counts must come from the audio thread.
    page.click('#motion')
    page.evaluate('mleko.transport.play()')
    page.wait_for_function("mleko.performance.read().meter.momentary>-90")
    key('record').click()
    page.wait_for_function("mleko.take.read().status==='recording'")
    expect(key('wav')).to_be_disabled()
    assert page.evaluate("mleko.take.act('save')")==False
    page.wait_for_function('mleko.take.read().seconds>1.1')
    page.mouse.move(2,2)
    page.screenshot(path=out/'ConductorTakeLive.png',full_page=True)
    key('stop').click()
    page.wait_for_function("mleko.take.read().status==='ready'")
    assert page.evaluate('mleko.transport.state(0).playing')
    page.evaluate('mleko.transport.pause()')
    page.click('#motion')
    original=read()
    raw=download('wav')
    report['take']=check_audio(raw,original)
    print('take',report['take'],flush=True)
    assert original['mode']=='worklet'
    key('record').click()
    expect(page.locator('#takeConfirm')).to_be_visible()
    key('cancel').click()
    assert read()['frames']==original['frames']
    key('play').click()
    page.wait_for_function('mleko.take.read().playing && mleko.take.read().seconds>0.12')
    assert not page.evaluate('mleko.transport.state(0).playing')
    key('stop').click()
    assert not read()['playing']
    page.evaluate("""()=>{
      const t=mleko.transport;
      t.seek(0,mleko.deck(0).grid.secondsAt(9.4));t.seek(1,mleko.deck(1).grid.secondsAt(5.2));
      t.setTune(1,1.875);t.setRate(0,1.032);t.setLoop(1,true);
      for(const [id,n] of [['volume',43],['mix',362]]){
        const el=document.getElementById(id);el.value=n;el.dispatchEvent(new Event('input'));
      }
    }""")
    cue(0,'pad-3').tap()
    cue(1,'half').click()
    cue(0,'loop').click()
    cue(1,'pfl').click()
    page.locator('[data-cue=split] button').click()
    page.wait_for_timeout(250)
    saved=setup()
    assert 'pad: 4, at: 9beat' in saved['source'] and 'at: 9beat, length: 4beat, enabled: true' in saved['source']
    assert saved['manual']=='362' and saved['volume']==.43 and saved['decks'][1]['loop'],saved
    key('session').click()
    key('save').click()
    page.wait_for_function('mleko.take.read().slot && !mleko.take.read().busy')
    page.mouse.move(2,2)
    page.screenshot(path=out/'ConductorTakeSession.png')
    key('save').click()
    key('cancel').click()
    session=download('export')
    assert session[:8]==b'MLEKOSES' and session.endswith(raw)
    report.update(exportBytes=len(session),slotBytes=read()['slot']['size'])
    # A fresh document starts with the demo. Restore only on request.
    page.reload()
    page.wait_for_function(ready,timeout=60000)
    assert page.evaluate('mleko.source')==example and not read()['hasTake'] and read()['slot']
    key('session').click()
    key('restore').click()
    key('confirm').click()
    page.wait_for_function("!document.getElementById('takeSession').open && mleko.take.read().hasTake")
    assert setup()==saved,(setup(),saved)
    assert page.evaluate("mleko.performance.read().phones.mode==='main'&&!mleko.performance.read().phones.pfl.some(Boolean)")
    assert download('wav')==raw
    report.update(reloaded=True,restorePaused=True,devicePrivate=True,deviceWavIdentical=True)
    key('session').click()
    key('forget').click()
    key('confirm').click()
    page.wait_for_function('!mleko.take.read().busy && !mleko.take.read().slot')
    assert setup()==saved
    page.close()
    page=new_page()
    page.wait_for_function(ready,timeout=60000)
    assert not read()['slot']
    key('session').click()
    page.locator('#takeFile').set_input_files(dict(name='Set.mleko-session',mimeType='application/octet-stream',buffer=session))
    key('confirm').click()
    page.wait_for_function("!document.getElementById('takeSession').open && mleko.take.read().hasTake")
    assert setup()==saved
    assert download('wav')==raw and not read()['slot']
    report.update(portableWavIdentical=True,freshProfile=True)
    # Alter a byte in the take. The prior good session must still work.
    damaged=bytearray(session);damaged[-18]^=7
    key('session').click()
    page.locator('#takeFile').set_input_files(dict(name='Damaged.mleko-session',mimeType='application/octet-stream',buffer=bytes(damaged)))
    key('confirm').click()
    page.wait_for_function('!!mleko.take.read().error')
    report['rejected']=read()['error']
    key('close').click()
    assert setup()==saved and download('wav')==raw
    key('play').click()
    page.wait_for_function('mleko.take.read().playing && mleko.take.read().seconds>.07')
    page.evaluate('mleko.transport.play(0)')
    assert not read()['playing']
    page.evaluate('mleko.transport.pause()')
    report['deckStopsReview']=True
    for width in [1512,1341,1280,1100,1080,1024,941,861,768,506,390,360,320]:
        page.set_viewport_size(dict(width=width,height=982 if width>=941 else 844))
        page.wait_for_timeout(135)
        dims=page.evaluate("""()=>{
          const keys=[...document.querySelectorAll('#takeRack .takeKey button')].map(b=>b.getBoundingClientRect());
          const rack=document.querySelector('#takeRack').getBoundingClientRect();
          const overlap=['#brand','#top .controls'].some(id=>{
            const r=document.querySelector(id).getBoundingClientRect();
            return Math.min(r.right,rack.right)-Math.max(r.left,rack.left)>1 &&
              Math.min(r.bottom,rack.bottom)-Math.max(r.top,rack.top)>1;
          });
          return {width:innerWidth,scroll:document.documentElement.scrollWidth,overlap,buttons:keys.length,
            minSize:Math.min(...keys.map(r=>Math.min(r.width,r.height))),visible:keys.every(r=>r.left>=0&&r.right<=innerWidth)};
        }""")
        assert dims['buttons']==5 and not dims['overlap'] and dims['visible'] and dims['scroll']<=width and dims['minSize']>=24,dims
        report['widths'].append(dims)
        if width==390:
            page.wait_for_function("!document.getElementById('notice').textContent")
            page.evaluate('scrollTo(0,0)')
            page.screenshot(path=out/'ConductorTakePhone.png',full_page=True)
            key('session').tap()
            expect(page.locator('#takeSession')).to_be_visible()
            key('close').tap()
    assert not report['errors'] and not report['requests'],report
    print('PASS · take playback, local slot, fresh profile, byte-for-byte WAV, rejection, layouts')
(out/'conductor-take-player.json').write_text(json.dumps(report,indent=2)+'\n')
