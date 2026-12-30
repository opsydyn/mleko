"""Browser-to-HTTP Correction integration, no external model calls."""
import json, os, shutil, socket, subprocess, tempfile, threading, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
offline=os.environ.get('CORRECTION_RULES')=='1'
touch=os.environ.get('SYNAPSE_TOUCH_TEST')=='1'
studio=touch or os.environ.get('SYNAPSE_STUDIO_TEST')=='1'
mastering=studio or os.environ.get('SYNAPSE_MASTER_TEST')=='1'
adaptive=studio or os.environ.get('SYNAPSE_ADAPTIVE_TEST')=='1'
precision=studio or os.environ.get('SYNAPSE_PRECISION_TEST')=='1'
calls=[]
gate=threading.Event()
class Provider(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['content-length'])))
        calls.append(data)
        self.send_response(200)
        self.end_headers()
        if data['phase']=='Plan':
            output=json.dumps({'tasks':[dict(slot=2,instruction='Design the mix',after=[])]})
        else:
            import re
            citation=re.search(r'\[[0-9a-f]{8}-F1\]',data['prompt'])
            output='Check the loudness gap.\nPATCH '+citation.group()+' eq 800 -2 comp -18 2 width 110' if citation else 'No reference measurements.'
            if mastering and citation:
                output+='\nPATCH '+citation.group().replace('F1','F2')+' eq 110 1.5 comp -18 1 width 100'
            if adaptive and citation:
                def tagged(m):
                    role=re.search(re.escape(m[2])+r'[^\n]*? · section (\w+)',data['prompt'])
                    return m[1]+' section '+role[1]+' amount 80'
                output=re.sub(r'(PATCH (\[\w+-F\d\])[^\n]+)',tagged,output)
            if precision and citation:
                output+='\nCURVE '+citation.group()+' phrase 2 { eq { at 0 wet 80 at 100 wet 80 } dynamics { at 0 wet 80 at 100 wet 80 } width { at 0 wet 80 at 100 wet 80 } }'
        self.wfile.write(json.dumps(dict(type='result',text=output)).encode())

mock=ThreadingHTTPServer(('127.0.0.1',0),Provider)
threading.Thread(target=mock.serve_forever,daemon=True).start()
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
with tempfile.TemporaryDirectory() as tmp:
    config=Path(tmp)/'agents.json'
    config.write_text(json.dumps([dict(name=name,kind='agent',model=name,url=f'http://127.0.0.1:{mock.server_port}/step')
        for name in ['Director','Scout','Designer','Critic','Editor']]))
    proc=subprocess.Popen(['node','synapse/touch/server.mjs' if touch else 'synapse/studio/server.mjs' if studio else 'synapse/precision/server.mjs' if precision else 'synapse/adaptive/server.mjs' if adaptive else 'synapse/mastering/server.mjs' if mastering else 'synapse/correction/server.mjs','synapse/correction/rules.mjs' if offline else str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port),SYNAPSE_CORRECTION_DIR=tmp,SYNAPSE_MASTERING_DIR=tmp,SYNAPSE_ADAPTIVE_DIR=tmp,SYNAPSE_PRECISION_DIR=tmp,SYNAPSE_TOUCH_DIR=tmp,SYNAPSE_STUDIO_DIR=tmp),stderr=subprocess.PIPE,text=True)
    try:
        private=proc.stderr.readline().strip().split()[-1]
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio'])
            page=browser.new_page(viewport={'width':1440,'height':880})
            page.set_default_timeout(15000)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            bodies=[]
            page.on('request',lambda req:bodies.append(req.post_data or ''))
            page.add_init_script('''window.starts=[];window.stops=0;
            const proto=AudioBufferSourceNode.prototype,start=proto.start,stop=proto.stop;
            proto.start=function(...args){if(this.context instanceof AudioContext)window.starts.push([args[0],this.buffer.sampleRate,this.buffer.duration]);return start.apply(this,args)};
            proto.stop=function(...args){if(this.context instanceof AudioContext)window.stops++;return stop.apply(this,args)};''')
            page.goto(private)
            def status(id,text):
                if studio and id in ('patchValues','patchSource'):
                    assert text in page.text_content('#'+id)
                    return
                page.locator('#'+id).filter(has_text=text).wait_for(state='visible')
            click=page.click
            status('mode','SCORE PREVIEW')
            click('#edit')
            code=page.input_value('#code')
            page.fill('#code',code.replace('access local','access approved').replace('iterations 2','iterations 1').replace('window 5','window 4'))
            click('#apply')
            import math,struct,wave
            click('#compare')
            for i,rate in enumerate([48000,44100]):
                f=Path(tmp)/('private-mix.wav' if i==0 else 'secret-ref.wav')
                with wave.open(str(f),'wb') as out:
                    out.setparams((2,2,rate,0,'NONE',''))
                    pcm=bytearray()
                    period=round(rate*(.6 if i else .5))
                    for j in range(24*period):
                        section=j//(8*period)
                        hz=([60,4500,800] if i else [60,800,4500])[section]
                        amp=.37 if i and section==2 else .75
                        x=int(amp*32767*math.exp(-6*(j%period)/period)*math.sin(2*math.pi*hz*(j%period)/rate))
                        pcm.extend(struct.pack('<hh',x,x//4 if offline and i==0 else x))
                    out.writeframes(pcm)
                page.set_input_files(['#mixFile','#refFile'][i],str(f))
            click('#measurePair')
            status('pairTimes','00:04.000')
            status('pairTimes','00:09.600')
            status('phraseMap','3 phrase pairs')
            assert page.locator('#findingList button').count()==5
            assert page.evaluate('starts.length')==0
            click('#stopPair');click('#savePair')
            status('pairStatus','Report saved')
            page.check('#attachPair')
            click('#leavePair')
            page.fill('#brief','Compare these measurements and cite the loudness finding')
            click('#start');status('details','Reference v1');click('#accept')
            status('mode','DONE')
            assert offline or len(calls)==4 and all('Reference v1' in c['prompt'] for c in calls)
            assert all('private-mix' not in b and 'secret-ref' not in b and len(b)<16000 for b in bodies)
            assert offline or any('PATCH [12345678-F1]' in c['prompt'] for c in calls)
            assert page.evaluate('starts.length')==0
            click('.patchLink:has-text("Stereo")' if offline else '.patchLink:has-text("Loudness")' )
            status('cueStatus','Looping A')
            status('patchValues','90%' if offline else '800 Hz')
            assert page.is_disabled('#keepPatch') and not page.is_visible('#savePatch')
            page.wait_for_timeout(450)
            click('#compareB')
            page.wait_for_timeout(450)
            assert page.is_disabled('#keepPatch')
            click('#wet')
            status('cueStatus','Looping corrected')
            status('patchState','awaiting')
            a,b,c=page.evaluate('starts')
            assert a[0]==b[0]==c[0] and a[2]==b[2]==c[2]==4
            page.mouse.move(0,0)
            if not offline and not mastering: page.screenshot(path=root/'dist/Synapse-Correction.png')
            if precision:
                assert page.locator('#sectionLane button').count()==3
                click('#phraseText summary')
                code=page.input_value('#sectionCode')
                page.fill('#sectionCode',code.replace('at 0','at 1',1))
                click('#applyEnvelope')
                assert page.inner_text('#sectionError') and page.is_disabled('#keepPatch')
                page.fill('#sectionCode',code.replace('wet 80','wet 20',1))
                click('#applyEnvelope');click('#phraseText summary')
                if offline: click('[data-lane=width]')
                click('#addKey')
                dot=page.locator('#curveGraph circle').nth(1).bounding_box()
                graph=page.locator('#curveGraph').bounding_box()
                page.mouse.move(dot['x']+dot['width']/2,dot['y']+dot['height']/2)
                page.mouse.down()
                page.mouse.move(graph['x']+graph['width']*.64,graph['y']+graph['height']*.19,steps=6)
                page.mouse.up()
                assert 60<=int(page.input_value('#keyTime'))<=67
                assert 90<=int(page.input_value('#keyWet'))<=96
                assert page.is_disabled('#keepPatch')
                if not offline:
                    click('[data-lane=dynamics]');click('#addKey')
                    page.fill('#keyWet','28');page.press('#keyWet','Tab')
                    click('[data-lane=width]');click('#addKey')
                    page.fill('#keyWet','54');page.press('#keyWet','Tab')
                    click('[data-lane=eq]');click('#nextKey')
                if studio:
                    assert page.locator('#studioDials [role=slider]').count()==5
                    click('#armParam')
                    face=page.locator('[data-dial=gain] .studioFace')
                    face.scroll_into_view_if_needed()
                    b=face.bounding_box()
                    page.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2)
                    page.mouse.down();page.mouse.move(b['x']+b['width']/2,b['y']-8,steps=6);page.mouse.up()
                    assert 'gain {' in page.input_value('#sectionCode'),page.input_value('#sectionCode')
                    page.fill('#paramTime','72')
                    page.fill('#paramNumber','1.5');page.press('#paramNumber','Tab')
                    assert 'at 72 value 1.5' in page.input_value('#sectionCode')
                    click('#armParam')
                if touch:
                    click('#recordTake')
                    status('takeStatus','REC ·')
                    face.scroll_into_view_if_needed()
                    b=face.bounding_box()
                    page.mouse.move(b['x']+30,b['y']+30)
                    page.mouse.down()
                    for dy in [8,45,15]:
                        page.mouse.move(b['x']+30,b['y']+dy,steps=4)
                    page.mouse.up()
                    if page.get_attribute('#recordTake','aria-pressed')=='true':
                        click('#recordTake')
                    status('takeStatus','Original saved')
                    original=page.input_value('#sectionCode')
                    with page.expect_download() as raw: click('#saveTake')
                    take=json.loads(raw.value.path().read_text())
                    assert take['original']==original and len(take['events'])>1
                    assert 0<=take['events'][0]['frame']<take['events'][-1]['frame']<take['frames']
                    click('#playTake');status('takeStatus','RAW ·')
                    page.wait_for_timeout(300)
                    click('#recordTake')
                    assert page.locator('#takes option').count()==1
                    click('#askTake')
                    assert page.input_value('#sectionCode')==original
                    page.locator('#takeIdeas button').first.click()
                    assert page.input_value('#sectionCode')!=original and page.is_disabled('#keepPatch')
                    click('#undoIdea')
                    assert page.input_value('#sectionCode')==original
                    click('#askTake');page.locator('#takeIdeas button').last.click()
                    click('#restoreTake')
                    assert page.input_value('#sectionCode')==original
                    click('#askTake')
                    print('Live capture, raw archive, local proposals, undo and restore passed')
                first=page.input_value('#sectionCode')
                click('#dry');status('cueStatus','Looping A');page.wait_for_timeout(450)
                click('#compareB');page.wait_for_timeout(450)
                click('#wet');status('patchState','awaiting')
                if not offline:
                    page.mouse.move(0,0)
                    page.eval_on_selector('#reference','el=>el.scrollTop=0')
                    page.set_viewport_size(dict(width=1600 if studio else 1440,height=1320 if touch else 1160 if studio else 1060))
                    page.wait_for_timeout(200)
                    page.screenshot(path=root/('dist/Synapse-Touch.png' if touch else 'dist/Synapse-Studio.png' if studio else 'dist/Synapse-Precision.png'))
                if studio:
                    assert page.locator('#agentLinks button').count()>=1
                    for name in ['studioWave','studioSpectrum','agentGraph']:
                        assert page.eval_on_selector('#'+name,'c=>new Set(new Uint32Array(c.getContext("2d").getImageData(0,0,c.width,c.height).data.buffer)).size>5'),name
                    timeline=page.locator('#studioWave')
                    timeline.scroll_into_view_if_needed()
                    timeline.click(position=dict(x=timeline.bounding_box()['width']*.85,y=35))
                else:
                    page.locator('#sectionLane button').last.click()
                assert page.is_disabled('#keepPatch')
                assert first!=page.input_value('#sectionCode')
                click('#dry');status('cueStatus','Looping A');page.wait_for_timeout(450)
                click('#compareB');page.wait_for_timeout(450)
                click('#wet');status('patchState','awaiting')
                print('Precision drag, typed edits and second phrase approval passed')
            elif adaptive:
                assert page.locator('#sectionLane button').count()==3
                click('#envelopeEditor summary')
                code=page.input_value('#sectionCode')
                page.fill('#sectionCode',code.replace('fade 250','fade 0'))
                click('#applyEnvelope')
                assert page.inner_text('#sectionError') and page.is_disabled('#keepPatch')
                page.fill('#sectionCode',code.replace('fade 250','fade 180'))
                click('#applyEnvelope')
                assert page.input_value('[data-role=fade]')=='180'
                click('#envelopeEditor summary')
                assert page.is_disabled('#keepPatch')
                page.locator('#sectionControls input').first.fill('45')
                assert ' 45' in page.input_value('#sectionCode')
                page.locator('#sectionLane button:enabled').last.click()
                status('cueStatus','Looping A')
                page.wait_for_timeout(450)
                click('#compareB');page.wait_for_timeout(450)
                click('#wet');status('patchState','awaiting')
                if not offline:
                    page.eval_on_selector('#reference','el=>el.scrollTop=0')
                    page.mouse.move(0,0)
                    page.screenshot(path=root/'dist/Synapse-Adaptive.png')
            click('#keepPatch')
            status('patchState','Approved')
            with page.expect_download() as download: click('#savePatch')
            recipe=json.loads(download.value.path().read_text())
            assert recipe['width']==90 if offline else recipe['hz']==800 and recipe['width']==110 and recipe['ratio']==2
            assert 'private-mix' not in str(recipe)
            if precision:
                assert len(recipe['precision']['clips'])==2
                if touch:
                    assert recipe['precision']['clips'][0]['direct']['gain']
                elif studio:
                    assert [72,1.5] in recipe['precision']['clips'][0]['direct']['gain']
                    assert 'direct' not in recipe['precision']['clips'][1]
                if not offline: assert recipe['suggested']['phrase']==2
                assert page.is_disabled('#keyWet')
                click('#phraseText summary')
                with page.expect_download() as block: click('#exportEnvelope')
                assert block.value.path().read_text().strip()==page.input_value('#sectionCode')
                click('#phraseText summary')
            elif adaptive:
                assert recipe['automation']['levels']['fade']==180
                assert page.is_disabled('[data-role=fade]')
                click('#envelopeEditor summary')
                with page.expect_download() as block: click('#exportEnvelope')
                assert block.value.path().read_text().strip()==page.input_value('#sectionCode')
                click('#envelopeEditor summary')
            click('#dry')
            assert page.evaluate('starts.length')==(11 if touch else 9 if precision else 6 if adaptive else 3)
            if mastering:
                assert page.is_visible('#bounce') and not page.is_visible('#exportMaster')
                if not offline:
                    click('#leavePair')
                    click('.patchLink:has-text("Crest")')
                    status('cueStatus','Looping A')
                    page.wait_for_timeout(450)
                    click('#compareB')
                    page.wait_for_timeout(450)
                    click('#wet')
                    status('patchState','awaiting')
                    click('#keepPatch')
                    click('[aria-label="Move stage 2 up"]')
                    assert 'Crest' in page.locator('#masterChain label').first.inner_text()
                click('#bounce')
                status('masterStatus','trim')
                click('#playMaster')
                status('cueStatus','Looping master')
                count=page.evaluate('starts.length')
                click('#masterRef');click('#rawMix');click('#playMaster')
                assert page.evaluate('starts.length')==count
                assert page.locator('#masterReadings tr').count()==3
                assert float(page.locator('#masterReadings tr:nth-child(2) td:nth-child(3)').inner_text())<=-1
                page.mouse.move(0,0)
                page.eval_on_selector('#reference','el=>el.scrollTop=0')
                if not offline and not adaptive: page.screenshot(path=root/'dist/Synapse-Mastering.png')
                with page.expect_download() as wav: click('#exportMaster')
                with wave.open(str(wav.value.path()),'rb') as audio:
                    assert audio.getparams()[:4]==(2,3,48000,576000)
                page.set_viewport_size(dict(width=390,height=844))
                assert page.evaluate('document.querySelector("#reference").scrollWidth <= document.querySelector("#reference").clientWidth+1')
                page.locator('#masterChain input').first.uncheck()
                assert not page.is_visible('#exportMaster')
                if not offline:
                    page.locator('#patchBank button').last.click()
                    click('#dropPatch')
                page.set_viewport_size(dict(width=1440,height=880))
                print('Mastering approvals, playback, WAV, bypass and mobile passed')
            click('#findingList button:nth-child(2)')
            assert not page.is_visible('#patchPanel')
            click('#patchBank button')
            status('patchState','Approved')
            click('#dropPatch')
            assert page.locator('#patchBank button').count()==0
            click('#leavePair')
            click('.patchLink:has-text("Stereo")' if offline else '.patchLink:has-text("Loudness")' )
            assert page.is_disabled('#keepPatch')
            page.set_viewport_size(dict(width=390,height=844))
            assert page.evaluate('document.querySelector("#reference").scrollWidth <= document.querySelector("#reference").clientWidth+1')
            click('#dropPatch')
            if precision:
                page.select_option('#phraseAdvisor select','3')
                click('#phraseAdvisor button:has-text("New stage")')
                status('sectionHint','P3')
                assert page.is_disabled('#keepPatch')
                page.fill('[data-target=gain]','-1.5')
                page.press('[data-target=gain]','Tab')
                status('patchValues','-1.5 dB')
                click('#dropPatch')
                if offline:
                    click('#phraseAdvisor button:has-text("Local suggestion")')
                    status('patchSource','Local analysis')
                    status('sectionHint','P3')
                    click('#dropPatch')
            click('#releasePair')
            click('#leavePair')
            assert page.locator('#citations button').count()==0
            assert not errors,errors
            browser.close()
            print('Correction preview, approval, download, recall, revoke, discard and mobile passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
