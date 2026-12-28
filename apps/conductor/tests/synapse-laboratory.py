"""Browser-to-HTTP Laboratory integration, no external model calls."""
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
            items={
                'Draft':('question','Room acoustics','Does the room exaggerate cancellation?'),
                'Review':('challenge','Off-axis cancellation','The side seats lost 6 dB at the crossover.'),
                'Final':('experiment','Stereo phase sweep','stereo 80 Hz sweep 120 deg steps 9 minimum 70%')}
            kind,title,body=items[data['phase']]
            output=body+'\nDISCOVERY '+json.dumps(dict(kind=kind,target=1,title=title,body=body,quote=body))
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
    proc=subprocess.Popen(['node','synapse/laboratory/server.mjs',str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port),SYNAPSE_LABORATORY_DIR=tmp),stderr=subprocess.PIPE,text=True)
    try:
        private=proc.stderr.readline().strip().split()[-1]
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio'])
            page=browser.new_page(viewport={'width':1440,'height':880})
            page.set_default_timeout(6000)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(private)
            def status(id,text):
                page.locator('#'+id).filter(has_text=text).wait_for(state='visible')
            click=page.click
            status('mode','SCORE PREVIEW')
            click('#edit')
            code=page.input_value('#code')
            page.fill('#code',code.replace('access local','access approved').replace('iterations 2','iterations 1'))
            click('#apply')
            click('#browse')
            page.fill('#heading','Bass translation')
            page.fill('#bodyNote','The bass retains at least 70% of its RMS level in mono across the sweep.')
            page.check('#share')
            click('#storeNote')
            status('feedback','saved')
            click('#attach')
            click('#leave')
            page.fill('#brief','Evaluate bass translation across the venue')
            click('#start');click('#accept')
            status('mode','DONE')
            assert len(calls)==4 and all('Bass translation' in c['prompt'] for c in calls)
            status('review','3')
            click('#review')
            for title in ['Room acoustics','Off-axis cancellation','Stereo phase sweep']:
                status('claimTitle',title)
                status('relation','Bass translation')
                assert not page.is_visible('#mayShare')
                click('#approve')
            page.locator('#inbox').wait_for(state='hidden')
            click('#browse')
            status('bench','0 / 8 RUNS')
            click('#runTest');click('#abortTest')
            status('bench','0 / 8 RUNS')
            click('#runTest');click('#allowTest')
            status('bench','FAIL · 50%')
            assert page.locator('#bench .meter i').count()==9
            page.mouse.move(1,1)
            page.wait_for_timeout(450)
            page.screenshot(path=root/'dist/Synapse-Laboratory.png')
            click('#challengeResult')
            status('noteTitle','Mono retention · 50%')
            status('trail','Contested')
            status('contents','120°  50%')
            assert len(calls)==4
            click('#newNote')
            page.select_option('#kind','experiment')
            click('#recipe')
            assert 'sweep 120' in page.input_value('#bodyNote')
            for w,h in [(1280,720),(390,844)]:
                page.set_viewport_size(dict(width=w,height=h))
                assert page.evaluate('document.querySelector("#library").scrollWidth <= document.querySelector("#library").clientWidth+1')
            click('#leave')
            assert not errors,errors
            browser.close()
            print('Laboratory review, cancellation, phase sweep, evidence and mobile layout passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
