"""Linked real-time stereo and MIDI session through an offline copy of the packed player."""
from pathlib import Path
import sys, hashlib, io, json, math, shutil, wave
from playwright.sync_api import sync_playwright
from conductor_midi import emulate

root=Path(__file__).resolve().parents[1]
cinema='--cinema' in sys.argv
name='Cinema' if cinema else 'Duplex'
html=(root/('dist/Carbon-'+name+'.html')).read_bytes()
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
url='https://duplex.test/player'
digest=lambda b:hashlib.sha256(b).hexdigest()
report=dict(playerSHA256=digest(html),errors=[],requests=[],virtualMIDI=True)

with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    page=browser.new_page(offline=True,viewport=dict(width=1512,height=1590),reduced_motion='no-preference')
    page.add_init_script(emulate)
    js,wait=page.evaluate,page.wait_for_function
    def error(e):
        print('PAGE ERROR',str(e)[:330],flush=True)
        report['errors'].append(str(e)[:330])
    page.on('pageerror',error)
    page.on('request',lambda r:report['requests'].append(r.url[:100]) if r.url!=url and r.url.startswith('http') else None)
    page.route(url,lambda r:r.fulfill(body=html,content_type='text/html'))
    page.set_default_timeout(12000)
    def open_player():
        page.goto(url)
        wait('()=>window.mleko?.take && !mleko.take.read().busy && mleko.take.read().storage && mleko.stage.last',timeout=65000)
    def key(name):
        page.click('[data-take="'+name+'"] button')
    def control(name):
        page.click('[data-port-key="'+name+'"] button')
    def trace(name):
        page.click('[data-trace-key="'+name+'"] button')
    def download(name):
        with page.expect_download() as job:key(name)
        return job.value.path().read_bytes()
    def photo(tag):
        page.mouse.move(1,1)
        page.screenshot(path=evidence/('Conductor'+name+tag+'.png'),full_page=True)
    open_player()
    assert js('mleko.trace.read().linked')
    trace('link')
    assert not js('mleko.trace.read().linked')
    trace('link')
    control('open')
    control('midi')
    control('pickup')
    wait('mleko.port.read().io.selected==="virtual-pad"')
    page.keyboard.press('Escape')
    wait('!portPanel.open')
    print('Ready',js('mleko.take.read()'),flush=True)
    key('record')
    wait('mleko.take.read().status==="recording"')
    assert js('mleko.take.read().linked && mleko.trace.read().writing')
    assert not js('mleko.take.act("save")')
    # Two distinct values at the same musical beat must remain on the tape.
    js('sendMidi([176,19,32])')
    wait('mleko.take.read().seconds>.35')
    js('sendMidi([176,19,96])')
    wait('mleko.take.read().seconds>.65')
    trace('replay')
    wait('mleko.trace.read().beat>1.3')
    js('sendMidi([176,17,0])')
    page.wait_for_timeout(360)
    js('sendMidi([176,17,127])')
    for i in range(13):
        js('i=>{sendMidi([176,19,(i*17+2)%127]);sendMidi([176,16,16+i*7]);}',i)
        page.wait_for_timeout(60)
    photo('Record')
    js('mleko.transport.seek(0,mleko.deck(0).grid.secondsAt(1))')
    page.wait_for_timeout(480)
    js('sendMidi([176,19,55])')
    page.wait_for_timeout(240)
    js('mleko.transport.pause()')
    page.wait_for_timeout(260)
    print('Capture',js('mleko.take.read()'),flush=True)
    key('stop')
    wait('mleko.take.read().status==="ready"')
    take=report['take']=js('mleko.take.read()')
    print('Ready',take,flush=True)
    assert take['paired'] and take['anchors']>100 and take['moves']==31 and not take['error'],take
    assert not js('mleko.trace.read().writing')
    assert js('mleko.plan.gestures.length')>529
    sample=js("""()=>{
      const t=mleko.take,r=t.read(), pos=[];
      let prior=-1,previousBeat=-1,drops=0,gate=[],last;
      for(let f=0;f<r.frames;f+=Math.round(r.sampleRate/1000)){
        const {values,beat}=t.sample(f);
        const value=values['ring.morph'];
        if(value!==prior && beat===0)pos.push(value);
        if(beat<previousBeat-.25)drops++;
        if(values['mix.volume']!==last)gate.push(f);
        prior=value;previousBeat=beat;last=values['mix.volume'];
      }
      return {pos,drops,gate};
    }""")
    print('Sync',sample,flush=True)
    assert 32/127 in sample['pos'] and 96/127 in sample['pos'] and sample['drops']>=1
    assert len(sample['gate'])==2
    report['clock']=sample
    raw=download('wav')
    report['wavSHA256']=digest(raw)
    with wave.open(io.BytesIO(raw)) as w:
        assert w.getnchannels()==2 and w.getsampwidth()==3
        assert w.getframerate()==take['sampleRate'] and w.getnframes()==take['frames']
        sr=w.getframerate()
        pcm=w.readframes(w.getnframes())
    a,b=sample['gate']
    def rms(i,j,c):
        samples=range(i*6+c*3,j*6,42)
        return math.sqrt(sum((int.from_bytes(pcm[k:k+3],'little',signed=True)/8388608)**2 for k in samples)/len(samples))
    report['stereoRms']=[rms(0,take['frames'],k) for k in range(2)]
    report['muteRms']=[rms(a+round(.10*sr),b-round(.03*sr),k) for k in range(2)]
    assert min(report['stereoRms'])>.002 and max(report['muteRms'])<1e-5,report
    edited=js('mleko.source')
    report['scoreSHA256']=digest(edited.encode())
    (evidence/('Conductor'+name+'Recorded.mleko')).write_text(edited)
    key('play')
    wait('mleko.take.read().playing && mleko.take.read().seconds>.15 && mleko.stage.last.takeFrame>0')
    def playback():
        return js("""async()=>{
          let worst=0,beatError=0,n=0;
          const seen=new Set();
          for(let i=0;i<18;i++){
            await new Promise(requestAnimationFrame);
            const view=mleko.stage.last;
            if(view.takeFrame==null)continue;
            const expected=mleko.take.sample(view.takeFrame);
            beatError=Math.max(beatError,Math.abs(expected.beat-view.gestureBeat));
            for(const target of ['ring.morph','ring.scatter','silk.width'])if(target in expected.values){
              worst=Math.max(worst,Math.abs(expected.values[target]-view.params[target]));n++;
            }
            seen.add(view.takeFrame);
          }
          return {worst,beatError,checks:n,frames:seen.size,queued:mleko.take.read().queued};
        }""")
    report['replay']=playback()
    print('Replay',report['replay'],flush=True)
    assert report['replay']['worst']==report['replay']['beatError']==0 and report['replay']['frames']>=4
    assert report['replay']['queued']<=6
    js('mleko.take.seek(Math.round(mleko.take.read().sampleRate*1.25))')
    wait('mleko.stage.last.takeFrame>mleko.take.read().sampleRate*1.25')
    photo('Replay')
    key('stop')
    assert not js('mleko.take.read().playing')
    if cinema:
        # Also retain a clean, immediately playable session for this take.
        with page.expect_download() as job:
            assert js('mleko.take.act("export")')
        session=job.value.path().read_bytes()
        assert session[:8]==b'MLEKOSES' and int.from_bytes(session[8:12],'little')==4
        (evidence/'ConductorCinemaRecorded.mleko-session').write_bytes(session)
        report['sessionSHA256']=digest(session)
    # Live score edits must not change the take's frozen plan.
    before=js('mleko.take.sample(0).values["silk.width"]')
    page.click('#edit')
    js("""()=>{const el=document.getElementById('ce-code');
      el.value=el.value.replace('gesture(silk.width, 0beat, 0.5,','gesture(silk.width, 0beat, 0.25,');
      el.dispatchEvent(new Event('input'))}""")
    page.click('#ce-apply')
    wait('!studio.open')
    assert js('mleko.take.sample(0).values["silk.width"]')==before
    assert js('mleko.engine.carbon.gestureFrame(mleko.plan,0)["silk.width"]')==.25
    key('session')
    saved=download('export')
    assert saved[:8]==b'MLEKOSES' and int.from_bytes(saved[8:12],'little')==(4 if cinema else 3)
    report['sessionBytes']=len(saved)
    key('save')
    wait('mleko.take.read().slot && !mleko.take.read().busy')
    open_player()
    wait('mleko.take.read().slot')
    assert js('mleko.take.act("restore")')
    assert js('mleko.take.read().paired') and not js('permissionsRequested.length')
    assert js('mleko.take.sample(0).values["silk.width"]')==before
    assert digest(download('wav'))==report['wavSHA256']
    report['restored']=True
    assert js('mleko.take.act("open",new Blob([]))') is False
    assert js('mleko.take.read().paired')
    page.set_input_files('#takeFile',dict(name='test.mleko-session',mimeType='application/octet-stream',buffer=saved))
    key('confirm')
    wait('!takeSession.open && !mleko.take.read().busy')
    assert download('wav')==raw
    report['portable']=True
    if cinema:
        from conductor_cinema import verify_movie
        verify_movie(page,report,photo,pcm,edited,evidence)
    report['widths']=[]
    for width in [1512,1280,1091,1080,860,790,616,615,510,390,360,320]:
        page.set_viewport_size(dict(width=width,height=1000))
        page.wait_for_timeout(90)
        result=js("""()=>({width:innerWidth,over:Math.max(traceRack.scrollWidth-traceRack.clientWidth,
          duplexRail.scrollWidth-duplexRail.clientWidth,takeRack.scrollWidth-takeRack.clientWidth)})""")
        if cinema:
            film=js('''()=>({width:filmStrip.scrollWidth-filmStrip.clientWidth,
                           height:filmStrip.offsetHeight,label:filmProgress.offsetWidth})''')
            assert film['width']<=1 and film['height']<168 and film['label']>130,film
            result['film']=film
        assert result['over']<=1,result
        report['widths'].append(result)
        if width==390: page.locator('#traceRack').screenshot(path=evidence/('Conductor'+name+'Phone.png'))
    # Punch in while the operator holds a manual fader and Read is off.
    # REC must not silently return the fader to the score.
    trace('read')
    js("""()=>{const f=document.getElementById('mix');
      f.value=243;f.dispatchEvent(new Event('input',{bubbles:true}))}""")
    wait('document.getElementById("auto").getAttribute("aria-pressed")==="false"')
    key('record')
    key('confirm')
    wait('mleko.take.read().status==="recording" && mleko.take.read().seconds>.18')
    assert not js('mleko.trace.read().reading')
    assert js('document.getElementById("auto").getAttribute("aria-pressed")')=='false'
    key('stop')
    wait('mleko.take.read().status==="ready"')
    assert js('mleko.take.sample(0).values["mix.position"]')==.243
    assert js('mleko.take.sample(0).values["silk.width"]??null') is None
    report['punchIn']=True
    trace('link')
    key('record')
    key('confirm')
    wait('mleko.take.read().status==="recording" && mleko.take.read().seconds>.18')
    assert not js('mleko.trace.read().writing')
    key('stop')
    wait('mleko.take.read().status==="ready"')
    assert not js('mleko.take.read().paired')
    assert download('wav')[:4]==b'RIFF'
    report['stereoOnly']=True
    assert not report['errors'] and not report['requests'],report
    print('Restored and verified',len(report['widths']),'widths')
(evidence/('conductor-'+name.lower()+'-player.json')).write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
