"""Browser-to-HTTP Memory integration, no external model calls."""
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
            output={'Draft':'Private proposal','Review':'Private findings','Final':'Preserve the bass in mono.'}[data['phase']]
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
    proc=subprocess.Popen(['node','synapse/memory/server.mjs',str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port),SYNAPSE_MEMORY_DIR=tmp),stderr=subprocess.PIPE,text=True)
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
            page.fill('#brief','translation')
            click('#browse')
            page.locator('#newDiscovery').wait_for()
            assert page.is_disabled('#share')
            page.fill('#heading','Private mix')
            page.fill('#bodyNote','Never send this')
            click('#storeNote')
            status('feedback','saved')
            click('#leave')
            click('#edit')
            code=page.input_value('#code')
            page.fill('#code',code.replace('access local','access approved').replace('iterations 2','iterations 1'))
            click('#apply')
            click('#browse')
            page.locator('#attach').wait_for()
            assert page.is_disabled('#attach')
            for name,note in [('Stereo field','Listen to stereo width during a breakdown.'),('Drum balance','Leave headroom for bass and drums.'),('Bass translation','Check bass in mono.'),('Phase check','Measure stereo phase and bass before widening.')]:
                click('#newNote')
                page.fill('#heading',name)
                page.fill('#bodyNote',note)
                page.check('#share')
                click('#storeNote')
                status('noteTitle',name)
            click('#attach')
            page.mouse.move(1,1)
            page.wait_for_timeout(350)
            page.screenshot(path=root/'dist/Synapse-Memory.png')
            click('#related')
            status('noteTitle','Bass translation')
            click('#leave')
            status('browse','1 attached')
            click('#edit');page.fill('#code',code);click('#apply')
            status('browse','0 attached')
            click('#browse')
            page.locator('#attach').wait_for()
            assert page.is_disabled('#attach')
            click('#leave')
            click('#edit');page.fill('#code',code.replace('access local','access approved').replace('iterations 2','iterations 1'));click('#apply')
            click('#browse')
            click('#attach');click('#leave')
            page.fill('#brief','Prepare a mix')
            click('#start')
            status('details','Measure stereo phase')
            assert not calls
            click('#accept')
            status('mode','DONE')
            assert len(calls)==4
            assert all('Measure stereo phase' in c['prompt'] and 'Never send this' not in c['prompt'] for c in calls)
            click('#remember')
            page.locator('#bodyNote').wait_for()
            assert page.input_value('#bodyNote')=='Preserve the bass in mono.'
            click('#storeNote')
            status('sourceNote','Editor')
            click('#forget');click('#removeNote')
            status('feedback','removed')
            click('#leave')
            with page.expect_download() as exported: click('#save')
            log=exported.value.path().read_text()
            assert 'Measure stereo phase' not in log and 'Never send this' not in log
            for w,h in [(1280,720),(390,844)]:
                page.set_viewport_size(dict(width=w,height=h))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            click('#clear');click('#accept')
            status('mode','SCORE PREVIEW')
            assert not errors,errors
            browser.close()
            print('Memory privacy, search, recall, output, deletion and trace passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
