"""Browser-to-HTTP Reference integration, no external model calls."""
import json, os, shutil, socket, subprocess, tempfile, threading, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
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
            output='Check the loudness gap '+citation.group() if citation else 'No reference measurements.'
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
    proc=subprocess.Popen(['node','synapse/translation/server.mjs',str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port),SYNAPSE_TRANSLATION_DIR=tmp),stderr=subprocess.PIPE,text=True)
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
                        pcm.extend(struct.pack('<hh',x,x))
                    out.writeframes(pcm)
                page.set_input_files(['#mixFile','#refFile'][i],str(f))
            def wait_audio(predicate):
                for _ in range(400):
                    if page.evaluate(predicate): return
                    page.wait_for_timeout(25)
                raise AssertionError(predicate)
            click('#measurePair')
            status('pairTimes','00:04.000')
            status('pairTimes','00:09.600')
            status('phraseMap','3 phrase pairs')
            assert page.locator('#findingList button').count()==5
            assert page.evaluate('starts.length')==0
            click('#listenA');status('cueStatus','Looping A')
            wait_audio('starts.length===2')
            click('#listenB');status('cueStatus','Looping B')
            a,b=page.evaluate('starts')
            assert a[0]==b[0] and a[1]==48000 and b[1]==48000 and a[2]==b[2]==4
            status('monitorState','×1.200')
            for band in ['mid','low','high','full','mid']:
                click('[data-band='+band+']')
                assert page.get_attribute('[data-band='+band+']','aria-pressed')=='true'
            click('#monoFold');status('monitorState','mono')
            assert page.evaluate('starts.length')==2
            rect=page.locator('#pairGraph').bounding_box()
            page.mouse.click(rect['x']+rect['width']*.207,rect['y']+rect['height']*.32)
            wait_audio('starts.length===4')
            page.mouse.move(1,1)
            page.wait_for_timeout(300)
            page.screenshot(path=root/'dist/Synapse-Translation.png')
            click('.phraseRows button:nth-child(3)')
            status('pairTimes','00:08.000')
            status('pairTimes','00:04.800')
            wait_audio('starts.length===6')
            click('#stopPair');click('#savePair')
            status('pairStatus','Report saved')
            page.check('#attachPair')
            click('#leavePair')
            assert page.evaluate('stops')==6
            page.fill('#brief','Compare these measurements and cite the loudness finding')
            click('#start');status('details','Reference v1');click('#accept')
            status('mode','DONE')
            assert len(calls)==4 and all('Reference v1' in c['prompt'] for c in calls)
            assert all('private-mix' not in b and 'secret-ref' not in b and len(b)<16000 for b in bodies)
            click('#citations button')
            status('cueStatus','Looping A')
            wait_audio('starts.length===8')
            click('#leavePair')
            wait_audio('stops===8')
            click('#compare')
            page.set_viewport_size(dict(width=390,height=844))
            assert page.evaluate('document.querySelector("#reference").scrollWidth <= document.querySelector("#reference").clientWidth+1')
            click('#beatLock')
            status('monitorState','Original speed')
            click('#listenA')
            status('cueStatus','Looping A')
            click('#beatLock')
            status('monitorState','Mix clock')
            status('cueStatus','Looping A')
            click('#releasePair')
            assert not page.is_visible('#pairGraph')
            click('#leavePair')
            assert page.locator('#citations button').count()==0
            monitor=(root/'synapse/translation/monitor.mjs').read_text().replace('export function','function')
            levels=page.evaluate('async()=>{'+monitor+'''
              const results=[];
              for(const [band,hz,mono] of [['low',40],['low',2000],['mid',800],['mid',40],['high',9000],['high',300],['full',400,true]]){
                const ctx=new OfflineAudioContext(2,24000,48000),bus=createMonitor(ctx);
                bus.set(band,!!mono);
                const s=ctx.createBufferSource();s.buffer=ctx.createBuffer(2,24000,48000);
                for(let i=0;i<24000;i++){
                  s.buffer.getChannelData(0)[i]=Math.sin(i*2*Math.PI*hz/48000);
                  s.buffer.getChannelData(1)[i]=-s.buffer.getChannelData(0)[i];
                }
                s.connect(bus.input);s.start();
                const out=await ctx.startRendering();
                results.push(Math.max(...out.getChannelData(0).slice(12000).map(Math.abs)));
              }
              return results;
            }''')
            print('Pass/stop amplitude and mono null',levels)
            assert min(levels[0:6:2])>.95 and max(levels[1:6:2])<.01 and levels[6]<1e-6
            assert not errors,errors
            browser.close()
            print('Translation graph, A/B cues, approvals, agent citations and mobile passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
